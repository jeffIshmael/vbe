class_name Source extends Node
## Where the game gets its design and its city from: the web page around it, or plain files when there is no page.
## Files: godot --path godot -- --spec=game.json --pieces=folder

signal piece(ix: int, iz: int, data: PackedByteArray)
signal command(name: String)

var host: JavaScriptObject
var args := {}
var _keep := []

func _init() -> void:
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else ""
	if OS.has_feature("web"):
		host = JavaScriptBridge.get_interface("neonhost")
	if host:
		var got := JavaScriptBridge.create_callback(func(a: Array) -> void: piece.emit(int(a[0]), int(a[1]), JavaScriptBridge.js_buffer_to_packed_byte_array(a[2]) if a[2] != null else PackedByteArray()))
		var told := JavaScriptBridge.create_callback(func(a: Array) -> void: command.emit(str(a[0])))
		_keep = [got, told] # the page can only call these while we hold on to them
		host.join(got, told)

func spec() -> Dictionary:
	var text := str(host.spec()) if host else FileAccess.get_file_as_string(args.get("spec", "res://game.json"))
	var d: Variant = JSON.parse_string(text)
	return d if d is Dictionary else {}

func ask(ix: int, iz: int) -> void:
	if host: host.piece(ix, iz)
	else: _file.call_deferred(ix, iz)

func _file(ix: int, iz: int) -> void: piece.emit(ix, iz, FileAccess.get_file_as_bytes("%s/%d_%d.piece" % [args.get("pieces", "res://city"), ix, iz]))

## Tell the page what happened, such as "ready" or "end".
func tell(what: String, data := {}) -> void:
	if host: host.tell(what, JSON.stringify(data))
	elif what != "progress": print("game: ", what, " ", JSON.stringify(data))
