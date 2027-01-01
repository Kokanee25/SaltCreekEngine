use super::*;
#[derive(Default)]
struct Group {
    pos: f64,
    edges: Vec<usize>,
    reaction: f64,
}

// Solve each clear span separately, with end moments and joint uplift
// from the overhangs. Returns peak moment, its location and uplift.
fn beam(g: &mut [Group], half: f64, w: f64, points: &[(f64, f64)]) -> (f64, f64, f64) {
    let last = g.len() - 1;
    let (a, b) = (g[0].pos, g[last].pos);
    let (mut left, mut right) = (w * (a + half).powi(2) * 0.5, w * (half - b).powi(2) * 0.5);
    g[0].reaction += w * (a + half);
    g[last].reaction += w * (half - b);
    for &(t, f) in points {
        if t < a {
            left += f * (a - t);
            g[0].reaction += f;
        }
        if t > b {
            right += f * (t - b);
            g[last].reaction += f;
        }
    }
    let mut worst = left.max(right);
    let mut cut = if left >= right { a } else { b };
    let mut uplift = 0.0_f64;
    if last == 0 {
        g[0].reaction = w * half * 2. + points.iter().map(|p| p.1).sum::<f64>();
        return (worst, cut, 0.);
    }
    for (pivot, sign, moment) in [(a, 1., left), (b, -1., right)] {
        let span = g
            .iter()
            .map(|p| (p.pos - pivot) * sign)
            .filter(|&d| d > 0.2)
            .min_by(f64::total_cmp);
        if let Some(l) = span {
            let mut restoring = w * l * l * 0.5;
            for &(t, f) in points {
                let d = (t - pivot) * sign;
                if d > 0. && d <= l {
                    restoring += d * f;
                }
            }
            uplift = uplift.max((moment - restoring) / l);
        }
    }
    for i in 0..last {
        let (a, b) = (g[i].pos, g[i + 1].pos);
        let l = b - a;
        let mut moment = w * l * l / 8.;
        if l >= 1e-6 {
            g[i].reaction += w * l * 0.5;
            g[i + 1].reaction += w * l * 0.5;
        }
        for &(t, f) in points {
            if t < a || t > b || (t == b && i + 1 != last) {
                continue;
            }
            if l < 1e-6 {
                g[i].reaction += f;
                continue;
            }
            moment += f * (t - a) * (b - t) / l;
            g[i].reaction += f * (b - t) / l;
            g[i + 1].reaction += f * (t - a) / l;
        }
        if moment > worst {
            worst = moment;
            cut = (a + b) * 0.5;
        }
    }
    (worst, cut, uplift)
}

impl Instance<'_> {
    fn groups(&self, m: &Member) -> Vec<Group> {
        let mut g: Vec<Group> = Vec::with_capacity(m.supports.len() + 1);
        for link in &m.supports {
            if self.state[link.lower].gone() {
                continue;
            }
            for pos in link.taps {
                if let Some(group) = g.iter_mut().find(|p| (p.pos - pos).abs() < 0.03) {
                    if group.edges.last() != Some(&link.edge) {
                        group.edges.push(link.edge);
                    }
                } else {
                    g.push(Group {
                        pos,
                        edges: vec![link.edge],
                        reaction: 0.,
                    });
                }
            }
        }
        if m.partners.iter().any(|&i| !self.state[i].gone()) {
            let pos = if m.direction().y >= 0. {
                m.half()
            } else {
                -m.half()
            };
            g.push(Group {
                pos,
                ..Group::default()
            });
        }
        g.sort_by(|a, b| a.pos.total_cmp(&b.pos));
        g
    }

    pub(super) fn solve(&mut self, i: Id) {
        let m = &self.b.members[i];
        let mut points = Vec::with_capacity(m.incoming.len());
        let mut total = m.weight;
        for p in &m.incoming {
            if !self.state[p.upper].gone() {
                let f = self.flow[p.edge];
                total += f;
                points.push((p.t, f));
            }
        }
        self.state[i].load = total;
        let keep = (1. - self.state[i].loss * self.b.weakening).max(0.02);
        if m.upright {
            if let Some(cap) = m.capacity {
                self.state[i].util = total / (cap * keep).max(1.);
            }
        }
        if m.grounded {
            return;
        }
        let live = |l: &&Bearing| !self.state[l.lower].gone();
        if m.upright {
            let n = m.supports.iter().filter(live).count();
            for link in m.supports.iter().filter(live) {
                self.flow[link.edge] = total / n as f64;
            }
            return;
        }
        let mut groups = self.groups(m);
        let half = m.half();
        let (moment, cut, uplift) =
            beam(&mut groups, half, m.weight / (2. * half).max(0.01), &points);
        let extent = groups.last().unwrap().pos - groups[0].pos;
        for s in &m.supports {
            self.flow[s.edge] = 0.;
        }
        for g in &groups {
            // A virtual ridge support returns its load to the nearest real bearing.
            let target = if g.edges.is_empty() {
                groups
                    .iter()
                    .filter(|p| !p.edges.is_empty())
                    .rev()
                    .min_by(|a, b| (a.pos - g.pos).abs().total_cmp(&(b.pos - g.pos).abs()))
                    .unwrap()
            } else {
                g
            };
            for &e in &target.edges {
                self.flow[e] += g.reaction / target.edges.len() as f64;
            }
        }
        if let Some(cap) = m.capacity {
            let mut strength = cap * keep;
            if extent <= 0.2 {
                strength = strength.min(self.b.joint);
            }
            self.state[i].util = (moment / strength.max(0.01)).max(uplift / self.b.uplift);
            self.state[i].cut = cut;
        }
    }

    // Propagate loss of the last bearing upwards. Unsupported and broken
    // are separate states until Western would release a disconnected group.
    pub(super) fn mark(&mut self) -> usize {
        // Start with neighbours in authored touch order, then walk upwards
        // through the reverse bearing links. Keep discovery order across
        // rounds so a group has a stable root independent of file row order.
        let mut stack = Vec::new();
        let mut neighbours = Vec::new();
        for &i in &self.changes {
            if !self.state[i].gone() {
                self.state[i].dirty = true;
            } else {
                // Western's incremental analysis seeds live neighbours even
                // when a previously unsupported group physically detaches.
                // Only the initial loss propagates up the bearing graph.
                if !self.state[i].unsupported {
                    stack.push(i);
                }
                neighbours.extend_from_slice(&self.b.members[i].touches);
            }
        }
        let discover = |i: Id, state: &mut [State], stack: &mut Vec<Id>, falling: &mut Vec<Id>| {
            let m = &self.b.members[i];
            if !state[i].gone() && !m.grounded && m.supports.iter().all(|p| state[p.lower].gone()) {
                state[i].unsupported = true;
                falling.push(i);
                stack.push(i);
            }
        };
        for i in neighbours {
            self.state[i].dirty = true;
            discover(i, &mut self.state, &mut stack, &mut self.falling);
        }
        while let Some(i) = stack.pop() {
            for link in &self.b.members[i].incoming {
                discover(link.upper, &mut self.state, &mut stack, &mut self.falling);
                self.state[link.upper].dirty = true;
            }
            for bearing in &self.b.members[i].supports {
                self.state[bearing.lower].dirty = true;
            }
            if self.state[i].unsupported {
                for &j in &self.b.members[i].touches {
                    self.state[j].dirty = true;
                }
            }
        }
        self.changes.clear();
        let mut n = 0;
        for i in (0..self.state.len()).rev() {
            if self.state[i].dirty && !self.state[i].gone() {
                n += 1;
                for link in &self.b.members[i].supports {
                    self.state[link.lower].dirty = true;
                }
            }
        }
        n
    }
    pub(super) fn update(&mut self) {
        debug_assert!(self.changes.is_empty());
        for i in (0..self.state.len()).rev() {
            if self.state[i].dirty {
                self.state[i].dirty = false;
                if !self.state[i].gone() {
                    self.solve(i);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bridge_and_cantilever() {
        let mut g = [
            Group {
                pos: -1.,
                ..Group::default()
            },
            Group {
                pos: 1.,
                ..Group::default()
            },
        ];
        assert_eq!(beam(&mut g, 1., 10., &[(0., 20.)]), (15., 0., 0.));
        assert_eq!((g[0].reaction, g[1].reaction), (20., 20.));
        assert_eq!(beam(&mut g[..1], 1., 10., &[(1., 20.)]), (60., -1., 0.));
        assert_eq!(g[0].reaction, 40.);
    }
}
