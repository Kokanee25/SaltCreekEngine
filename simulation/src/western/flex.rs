//! Isolated, small-deflection timber experiment. SI units, downward positive.
//! Eight Euler-Bernoulli elements, cubic Hermite interpolation, lumped inertia
//! and a backward Euler step. Does not change the rigid Western replay.
use super::*;

const N: usize = 8;
const D: usize = 2 * (N + 1);
type Row = [f64; D];
const DT: f64 = 1. / 60.;

pub struct Joist {
    span: f64,
    rigidity: f64,
    kg: f64,
    post: bool,
    u: Row,
    v: Row,
}

impl Building {
    /// The negative grain end is attached to the wall. The other end rests
    /// on a removable post. Accept only horizontal, axis-aligned sections.
    pub fn joist(&self, id: &str) -> Option<Joist> {
        let m = &self.members[self.index(id)?];
        let up = (0..3).find(|&i| m.basis.col(i).y.abs() > 0.99999)?;
        if up == m.axis || !m.timber || m.stiffness <= 0. || m.weight <= 0. {
            return None;
        }
        let depth = m.size[up] as f64;
        let width = m.size[3 - up - m.axis] as f64;
        Some(Joist::new(
            m.size[m.axis] as f64,
            width,
            depth,
            m.stiffness as f64,
            m.weight / 9.81,
        ))
    }
}

impl Joist {
    pub fn new(span: f64, width: f64, depth: f64, modulus: f64, kg: f64) -> Self {
        assert!([span, width, depth, modulus, kg]
            .into_iter()
            .all(|v| v.is_finite() && v > 0.));
        Self {
            span,
            rigidity: modulus * width * depth.powi(3) / 12.,
            kg,
            post: true,
            u: [0.; D],
            v: [0.; D],
        }
    }
    pub fn remove_post(&mut self) {
        self.post = false;
    }
    fn shape(&self, x: f64) -> (usize, [f64; 4]) {
        assert!((0.0..=self.span).contains(&x));
        let h = self.span / N as f64;
        let e = ((x / h) as usize).min(N - 1);
        let s = x / h - e as f64;
        (
            2 * e,
            [
                (1. + 2. * s) * (1. - s).powi(2),
                h * s * (1. - s).powi(2),
                s * s * (3. - 2. * s),
                h * s * s * (s - 1.),
            ],
        )
    }
    /// Downward deflection in metres at a distance along the joist.
    pub fn sag(&self, x: f64) -> f64 {
        let (i, n) = self.shape(x);
        (0..4).map(|j| n[j] * self.u[i + j]).sum()
    }
    /// A point load in newtons, plus self-weight. Call once per 60 Hz tick.
    pub fn step(&mut self, x: f64, force: f64) {
        assert!(force.is_finite() && force >= 0.);
        let h = self.span / N as f64;
        let k = self.rigidity / h.powi(3);
        let q = self.kg * 9.81 / self.span;
        let ke = [
            [12., 6. * h, -12., 6. * h],
            [6. * h, 4. * h * h, -6. * h, 2. * h * h],
            [-12., -6. * h, 12., -6. * h],
            [6. * h, 2. * h * h, -6. * h, 4. * h * h],
        ];
        let mut a = [[0.; D]; D];
        let mut rhs = [0.; D];
        let (node, n) = self.shape(x);
        for i in 0..4 {
            rhs[node + i] += force * n[i];
        }
        for e in 0..N {
            for i in 0..4 {
                let r = e * 2 + i;
                for j in 0..4 {
                    a[r][e * 2 + j] += k * ke[i][j];
                }
                rhs[r] += q * h * [0.5, h / 12., 0.5, -h / 12.][i];
                let mass = self.kg / (2. * N as f64) * if i % 2 == 0 { 1. } else { h * h / 12. };
                let inertia = mass / DT.powi(2);
                let damping = mass * 4. / DT;
                a[r][r] += inertia + damping;
                rhs[r] += (inertia + damping) * self.u[r] + inertia * DT * self.v[r];
            }
        }
        for i in [0, 1, 2 * N] {
            if i == 2 * N && !self.post {
                continue;
            }
            for row in &mut a {
                row[i] = 0.;
            }
            a[i] = [0.; D];
            a[i][i] = 1.;
            rhs[i] = 0.;
        }
        // Positive definite system, half-bandwidth three.
        for i in 0..D {
            let stop = (i + 4).min(D);
            for r in i + 1..stop {
                let f = a[r][i] / a[i][i];
                for c in i + 1..stop {
                    a[r][c] -= f * a[i][c];
                }
                rhs[r] -= f * rhs[i];
            }
        }
        for i in (0..D).rev() {
            let mut b = rhs[i];
            for j in i + 1..(i + 4).min(D) {
                b -= a[i][j] * self.u[j];
            }
            let u = b / a[i][i];
            self.v[i] = (u - self.u[i]) / DT;
            self.u[i] = u;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn post_loss_moving_load_and_recovery() {
        let mut j = Joist::new(2., 0.05, 0.2, 10e9, 10.);
        let settle = |j: &mut Joist, x, f| {
            for _ in 0..240 {
                j.step(x, f)
            }
        };
        settle(&mut j, 2., 800.);
        assert_eq!(j.sag(2.), 0.);
        assert!(j.sag(1.) > 0.);
        j.remove_post();
        j.step(2., 800.);
        let first = j.sag(2.);
        settle(&mut j, 2., 800.);
        let tip = j.sag(2.);
        let dead = 10. * 9.81 * 8. / (8. * j.rigidity);
        let expected = dead + 800. * 8. / (3. * j.rigidity);
        assert!(first > 0. && first < tip);
        assert!((tip - expected).abs() < 1e-8);
        for tick in 1..=60 {
            j.step(2. - tick as f64 / 60., 800.)
        }
        settle(&mut j, 1., 800.);
        let middle = j.sag(2.);
        assert!((middle - dead - 800. * 5. / (6. * j.rigidity)).abs() < 1e-8);
        settle(&mut j, 1., 0.);
        assert!((j.sag(2.) - dead).abs() < 1e-8);
        println!(
            "edge sag mm: first={:.4} tip={:.4} middle={:.4} unloaded={:.4}",
            first * 1000.,
            tip * 1000.,
            middle * 1000.,
            j.sag(2.) * 1000.
        );
    }
    #[test]
    fn elastic_scaling() {
        let deflection = |l, d, e| {
            let mut j = Joist::new(l, 0.05, d, e, 10.);
            j.remove_post();
            for _ in 0..600 {
                j.step(l, 200.);
            }
            j.sag(l)
        };
        let base = deflection(2., 0.2, 10e9);
        for (v, factor) in [
            (deflection(4., 0.2, 10e9), 8.),
            (deflection(2., 0.1, 10e9), 8.),
            (deflection(2., 0.2, 5e9), 2.),
        ] {
            assert!((v / base - factor).abs() < 1e-5);
        }
    }
}
