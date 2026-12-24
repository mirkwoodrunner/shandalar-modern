# Writes Godot's own license and those of the libraries inside it. Used by godot-licenses.mjs.
#   godot --headless --path godot --script <this file> -- <file to write>
extends SceneTree

func _init() -> void:
	var file := FileAccess.open(OS.get_cmdline_user_args()[0], FileAccess.WRITE)
	if file == null:
		quit(1)
		return
	file.store_string("Godot Engine %s\n\n%s\n" % [Engine.get_version_info().string, Engine.get_license_text()])
	file.store_string("\n%s\nParts of the engine and who made them\n%s\n" % ["=".repeat(80), "=".repeat(80)])
	for component in Engine.get_copyright_info():
		file.store_string("\n%s\n" % component.name)
		for part in component.parts:
			for holder in part.copyright:
				file.store_string("  (c) %s\n" % holder)
			file.store_string("  License: %s\n" % part.license)
	var texts := Engine.get_license_info()
	for license in texts:
		file.store_string("\n%s\nLicense: %s\n%s\n\n%s\n" % ["=".repeat(80), license, "=".repeat(80), texts[license]])
	file.close()
	quit(0)
