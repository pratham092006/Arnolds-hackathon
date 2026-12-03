import 'dart:async';
import 'dart:convert';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

typedef Json = Map<String, dynamic>;

class ApiException implements Exception {
  const ApiException(this.message);
  final String message;

  @override
  String toString() => message;
}

class CitizenApi {
  final _client = http.Client();
  static const _configuredUrl = String.fromEnvironment('API_URL');
  static const _configuredPortal = String.fromEnvironment('WEB_URL');
  Future<String>? _previewCookie;

  Uri? get _preview {
    if (kIsWeb ||
        defaultTargetPlatform != TargetPlatform.iOS ||
        _configuredUrl.isNotEmpty ||
        _configuredPortal.isEmpty) {
      return null;
    }
    final portal = Uri.tryParse(_configuredPortal);
    if (portal == null ||
        !['http', 'https'].contains(portal.scheme) ||
        portal.host.isEmpty ||
        !portal.queryParameters.containsKey('device_preview')) {
      return null;
    }
    return portal;
  }

  static const _demoUser = String.fromEnvironment(
    'DEMO_USER_ID',
    defaultValue: '36',
  );

  String get baseUrl {
    if (_configuredUrl.isNotEmpty) {
      return _configuredUrl.replaceFirst(RegExp(r'/+$'), '');
    }
    final portal = _preview;
    if (portal != null) return portal.resolve('/backend').toString();
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:8000';
    }
    return 'http://localhost:8000';
  }

  String get demoUser => _demoUser;

  Future<Map<String, String>> _requestHeaders() async {
    final portal = _preview;
    if (portal == null) return {'X-Demo-User': _demoUser};
    try {
      final cookie = await (_previewCookie ??= _connectPreview(portal));
      return {'X-Demo-User': _demoUser, 'Cookie': cookie};
    } on Exception {
      _previewCookie = null;
      rethrow;
    }
  }

  Future<String> _connectPreview(Uri portal) async {
    final response = await _client
        .send(http.Request('GET', portal)..followRedirects = false)
        .timeout(const Duration(seconds: 10));
    await response.stream.drain<void>();
    final cookie = response.headers['set-cookie']?.split(';').first;
    if (response.statusCode != 303 ||
        cookie == null ||
        !cookie.startsWith('cs_device_preview=')) {
      throw const ApiException('The device preview connection is unavailable.');
    }
    return cookie;
  }

  void close() => _client.close();

  Future<dynamic> request(String path, {Json? body}) => _read(() async {
    final uri = Uri.parse('$baseUrl$path');
    final headers = await _requestHeaders();
    if (body == null) return _client.get(uri, headers: headers);
    return _client.post(
      uri,
      headers: {...headers, 'Content-Type': 'application/json'},
      body: jsonEncode(body),
    );
  }());

  Future<Json> upload(XFile file) async {
    final length = await file.length();
    if (length > 10 * 1024 * 1024) {
      throw const ApiException('Choose an evidence file smaller than 10 MB.');
    }
    final extension = file.name.split('.').last.toLowerCase();
    final mime = switch (extension) {
      'png' => 'image/png',
      'jpeg' || 'jpg' => 'image/jpeg',
      'webp' => 'image/webp',
      'pdf' => 'application/pdf',
      _ => throw const ApiException('Choose a PNG, JPEG, WebP, or PDF file.'),
    };
    return await _read(() async {
      final request =
          http.MultipartRequest('POST', Uri.parse('$baseUrl/evidence'))
            ..headers.addAll(await _requestHeaders())
            ..files.add(
              http.MultipartFile(
                'file',
                file.openRead(),
                length,
                filename: file.name,
                contentType: http.MediaType.parse(mime),
              ),
            );
      return http.Response.fromStream(await _client.send(request));
    }()) as Json;
  }

  Future<String> transcribe(Uint8List wav, String language) async {
    final data = await _read(() async {
      final request =
          http.MultipartRequest(
            'POST',
            Uri.parse('$baseUrl/ai/transcribe/$language'),
          )
            ..headers.addAll(await _requestHeaders())
            ..files.add(
              http.MultipartFile.fromBytes(
                'file',
                wav,
                filename: 'recording.wav',
                contentType: http.MediaType('audio', 'wav'),
              ),
            );
      return http.Response.fromStream(await _client.send(request));
    }()) as Json;
    return data['text'] as String;
  }

  Future<dynamic> _read(Future<http.Response> pending) async {
    final http.Response response;
    try {
      response = await pending.timeout(const Duration(seconds: 45));
    } on TimeoutException {
      throw const ApiException(
        'The request timed out. Refresh My complaints before retrying a submission.',
      );
    } on http.ClientException {
      throw ApiException('Could not reach the API at $baseUrl.');
    }
    dynamic data;
    try {
      data = jsonDecode(utf8.decode(response.bodyBytes));
    } on FormatException {
      if (response.statusCode >= 200 && response.statusCode < 300) {
        throw const ApiException('The API returned an invalid response.');
      }
    }
    if (response.statusCode >= 200 && response.statusCode < 300) return data;
    if (response.statusCode == 403) _previewCookie = null;
    final detail = data is Map ? data['detail'] : null;
    final message = detail is List && detail.isNotEmpty && detail.first is Map
        ? detail.first['msg']
        : detail;
    throw ApiException(
      message is String ? message : 'Request failed (${response.statusCode}).',
    );
  }
}
