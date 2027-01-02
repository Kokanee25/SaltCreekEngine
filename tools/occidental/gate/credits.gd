extends SceneTree

func _initialize() -> void:
	var f := FileAccess.open(OS.get_cmdline_user_args()[0],FileAccess.WRITE)
	f.store_line(Engine.get_license_text())
	f.store_line(JSON.stringify(Engine.get_copyright_info(),"  "))
	for name in Engine.get_license_info():
		f.store_line(name)
		f.store_line(Engine.get_license_info()[name])
	f.close()
	quit()
