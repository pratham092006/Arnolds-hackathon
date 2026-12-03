import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:record/record.dart';

typedef VoiceUpdate = void Function(String id, String status, [String? text]);

/// Records speech with the system microphone and hands the WAV to the web page, which has
/// the API transcribe it. The in-app browser has no speech recognition, so the page uses
/// this for every language. [start]'s language is checked by the caller.
class DeviceVoice {
  DeviceVoice(this._update);

  static const languages = {'en', 'hi', 'mr', 'ta', 'bn', 'te', 'gu'};

  final VoiceUpdate _update;
  final AudioRecorder _recorder = AudioRecorder();
  static const _sampleRate = 16000;
  static const _maxBytes = _sampleRate * 2 * 30;

  String? _id;
  Timer? _deadline;
  StreamSubscription<Uint8List>? _stream;
  bool _recording = false;
  bool _stopping = false;
  BytesBuilder? _samples;

  Future<void> start(String id, String language) async {
    if (_id != null) {
      _update(id, 'error', 'Another voice recording is already active.');
      return;
    }
    _id = id;
    try {
      final allowed = await _recorder.hasPermission();
      if (_id != id) return;
      if (!allowed) {
        _update(id, 'denied');
        _id = null;
        return;
      }
      final samples = BytesBuilder(copy: false);
      final input = await _recorder.startStream(
        const RecordConfig(
          encoder: AudioEncoder.pcm16bits,
          sampleRate: _sampleRate,
          numChannels: 1,
        ),
      );
      if (_id != id) {
        await _recorder.cancel();
        return;
      }
      _samples = samples;
      _recording = true;
      _stream = input.listen((chunk) {
        final remaining = _maxBytes - samples.length;
        if (remaining > 0) {
          samples.add(
            chunk.length <= remaining
                ? chunk
                : Uint8List.sublistView(chunk, 0, remaining),
          );
        }
      });
      _deadline = Timer(const Duration(seconds: 29), () => unawaited(stop(id)));
      _update(id, 'recording');
    } catch (_) {
      if (_id == id) {
        await cancel();
        _update(id, 'error', 'Could not start the microphone.');
      }
    }
  }

  Future<void> stop(String id) async {
    if (_id != id || !_recording || _stopping) return;
    _stopping = true;
    _deadline?.cancel();
    _update(id, 'processing');
    try {
      await _recorder.stop();
      _recording = false;
      await _stream?.cancel();
      if (_id != id) return;
      final pcm = _samples!.takeBytes();
      if (pcm.length < _sampleRate) {
        _update(id, 'error', 'Record at least half a second of speech.');
        return;
      }
      // Hand the WAV to the web page, which uploads it through the portal's origin. The app's
      // own networking to a LAN address can be blocked by iOS (Local Network permission).
      if (_id == id) _update(id, 'audio', base64Encode(_makeWav(pcm)));
    } catch (error) {
      if (_id == id) {
        _update(id, 'error', 'Could not record the speech.');
      }
    } finally {
      if (_id == id) await cancel();
    }
  }

  Future<void> cancel({String? id, bool notify = false}) async {
    final active = _id;
    if (id != null && active != id) return;
    _id = null;
    _deadline?.cancel();
    _samples = null;
    await _stream?.cancel();
    _stream = null;
    if (_recording) {
      _recording = false;
      await _recorder.cancel();
    }
    _stopping = false;
    if (notify && active != null) _update(active, 'cancelled');
  }

  Future<void> dispose() async {
    await cancel();
    await _recorder.dispose();
  }

  Uint8List _makeWav(Uint8List pcm) {
    final bytes = Uint8List(44 + pcm.length);
    final header = ByteData.sublistView(bytes);
    bytes.setAll(0, 'RIFF'.codeUnits);
    header.setUint32(4, 36 + pcm.length, Endian.little);
    bytes.setAll(8, 'WAVEfmt '.codeUnits);
    header.setUint32(16, 16, Endian.little);
    header.setUint16(20, 1, Endian.little);
    header.setUint16(22, 1, Endian.little);
    header.setUint32(24, _sampleRate, Endian.little);
    header.setUint32(28, _sampleRate * 2, Endian.little);
    header.setUint16(32, 2, Endian.little);
    header.setUint16(34, 16, Endian.little);
    bytes.setAll(36, 'data'.codeUnits);
    header.setUint32(40, pcm.length, Endian.little);
    bytes.setAll(44, pcm);
    return bytes;
  }
}
