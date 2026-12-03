import 'dart:async';
import 'dart:convert';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart' show ShareParams, SharePlus;
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import 'api.dart';
import 'device_voice.dart';
import 'native_demo.dart' show CitizenHome, NativeDemoApp, portalTheme;

void main() => runApp(const CyberSuraksha());

bool get android => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

class CyberSuraksha extends StatelessWidget {
  const CyberSuraksha({super.key});

  @override
  Widget build(BuildContext context) {
    if (WebViewPlatform.instance == null) return const NativeDemoApp();
    return MaterialApp(
      title: 'Cyber Suraksha',
      debugShowCheckedModeBanner: false,
      theme: portalTheme(),
      home: const Portal(),
    );
  }
}

class Portal extends StatefulWidget {
  const Portal({super.key});

  @override
  State<Portal> createState() => _PortalState();
}

enum PortalPage {
  citizen('Citizen portal', '/', Icons.shield_outlined),
  dashboard('Public dashboard', '/dashboard', Icons.bar_chart),
  officer('Officer console', '/officer', Icons.badge_outlined),
  escalations(
    'Escalations',
    '/officer/escalations',
    Icons.assignment_late_outlined,
  ),
  bank('Bank desk', '/bank', Icons.account_balance_outlined);

  const PortalPage(this.label, this.path, this.icon);
  final String label;
  final String path;
  final IconData icon;

  static PortalPage forPath(String path) {
    for (final page in [escalations, officer, bank, dashboard]) {
      if (path == page.path || path.startsWith('${page.path}/')) return page;
    }
    return citizen;
  }
}

class _PortalState extends State<Portal> with WidgetsBindingObserver {
  static const _channel = MethodChannel('cyber_suraksha/assistant');
  static const _configuredPortalUrl = String.fromEnvironment('WEB_URL');
  final _api = CitizenApi();
  DeviceVoice? _voice;
  late final _portal = Uri.parse(
    _configuredPortalUrl.isNotEmpty
        ? _configuredPortalUrl
        : android
        ? 'http://10.0.2.2:3000'
        : 'http://localhost:3000',
  );
  late final WebViewController _controller;
  final _lastVisited = <PortalPage, Uri>{};
  Uri? _current;
  Uri? _requested;
  Uri? _afterPreviewHandshake;
  bool _hasLoadedPage = false;
  int _locationRevision = 0;
  Timer? _loadDeadline;
  bool _loadFailed = false;
  bool _ready = false;
  bool _canGoBack = false;
  int _progress = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _controller = WebViewController();
    _beginLoad();
    unawaited(_initialize());
    if (android) unawaited(_configureAssistant());
  }

  void _beginLoad() {
    _locationRevision++;
    _loadDeadline?.cancel();
    setState(() {
      _progress = 0;
      _loadFailed = false;
    });
    _loadDeadline = Timer(const Duration(seconds: 12), _showLoadError);
  }

  void _showLoadError() {
    _loadDeadline?.cancel();
    if (mounted) setState(() => _loadFailed = true);
  }

  Future<void> _load(Uri page) async {
    _requested = page;
    _beginLoad();
    try {
      await _controller.loadRequest(page);
    } on PlatformException {
      _showLoadError();
    }
  }

  Future<void> _switchTo(PortalPage page) async {
    final destination = _lastVisited[page] ?? _portal.resolve(page.path);
    if (!_ready || (_current == destination && !_loadFailed)) return;
    await _openDestination(destination);
  }

  Future<void> _openDestination(Uri destination) async {
    // Restore the preview cookie if a failed navigation interrupted sign-in.
    if (_loadFailed &&
        destination != _portal &&
        _portal.queryParameters.containsKey('device_preview')) {
      _afterPreviewHandshake = destination;
      await _load(_portal);
      return;
    }
    await _load(destination);
  }

  Future<void> _retry() async {
    if (!_ready) {
      _beginLoad();
      await _initialize();
      return;
    }
    final destination = _loadFailed
        ? _afterPreviewHandshake ?? _requested ?? _current ?? _portal
        : _current ?? _portal;
    await _openDestination(destination);
  }

  Future<void> _initialize() async {
    try {
      await _controller.setJavaScriptMode(JavaScriptMode.unrestricted);
      await _controller.setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: _allowNavigation,
          onPageStarted: (url) {
            if (!mounted) return;
            final page = Uri.tryParse(url);
            if (page == null || !_samePortal(page)) return;
            unawaited(_cancelVoice());
            _current = page;
            _requested = page;
            _beginLoad();
          },
          onProgress: (progress) {
            if (mounted) setState(() => _progress = progress);
          },
          onPageFinished: (url) {
            final page = Uri.tryParse(url);
            if (!mounted || page == null || !_samePortal(page)) return;
            _loadDeadline?.cancel();
            if (_loadFailed) return;
            final nextPage = _afterPreviewHandshake;
            _afterPreviewHandshake = null;
            if (nextPage != null && nextPage != page) {
              unawaited(_load(nextPage));
              return;
            }
            setState(() {
              _hasLoadedPage = true;
              _progress = 100;
            });
            unawaited(_refreshLocation(url));
          },
          onUrlChange: (change) {
            if (_progress == 100 && !_loadFailed) {
              unawaited(_refreshLocation(change.url));
            }
          },
          onHttpError: (error) {
            final request = error.request;
            if (request != null && request.uri == _current) _showLoadError();
          },
          onWebResourceError: (error) {
            if (error.isForMainFrame != false) _showLoadError();
          },
        ),
      );
      await _controller.addJavaScriptChannel(
        'CyberSurakshaEvidence',
        onMessageReceived: (message) =>
            unawaited(_shareEvidence(message.message)),
      );
      await _controller.addJavaScriptChannel(
        'CyberSurakshaVoice',
        onMessageReceived: (message) =>
            unawaited(_handleVoice(message.message)),
      );
      final platform = _controller.platform;
      if (platform is AndroidWebViewController) {
        await platform.setOnShowFileSelector(_chooseEvidence);
      }
      _ready = true;
      if (mounted) await _load(_portal);
    } on PlatformException {
      _showLoadError();
    }
  }

  Future<void> _handleVoice(String message) async {
    if (message.length > 150) return;
    final page = Uri.tryParse(await _controller.currentUrl() ?? '');
    if (!mounted ||
        page == null ||
        !_samePortal(page) ||
        !const ['/report', '/check'].contains(page.path)) {
      return;
    }
    // "start:<id>:<language>", "stop:<id>" or "cancel:<id>". Older pages send no language.
    final parts = message.split(':');
    if (parts.length < 2 ||
        parts.length > 3 ||
        !RegExp(r'^[a-zA-Z0-9-]{1,72}$').hasMatch(parts[1])) {
      return;
    }
    final action = parts[0];
    final id = parts[1];
    final language = parts.length == 3 ? parts[2] : 'mr';
    if (!DeviceVoice.languages.contains(language)) return;
    if (action == 'start') {
      _voice ??= DeviceVoice(_api, _sendVoiceUpdate);
      await _voice!.start(id, language);
    } else if (action == 'stop') {
      await _voice?.stop(id);
    } else if (action == 'cancel') {
      await _cancelVoice(id: id);
    }
  }

  void _sendVoiceUpdate(String id, String status, [String? text]) {
    if (!mounted) return;
    final data = jsonEncode({'id': id, 'status': status, 'text': text});
    unawaited(
      _controller
          .runJavaScript(
            'window.dispatchEvent(new CustomEvent("cyber-suraksha-voice", {detail: $data}))',
          )
          .catchError((Object _) {}),
    );
  }

  Future<void> _cancelVoice({String? id, bool notify = false}) async {
    try {
      await _voice?.cancel(id: id, notify: notify);
    } on PlatformException {
      // A backgrounded recording can already have been stopped by the OS.
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      unawaited(_cancelVoice(notify: true));
    }
  }

  Future<void> _shareEvidence(String message) async {
    if (message.length > 14 * 1024 * 1024) return;
    final current = Uri.tryParse(await _controller.currentUrl() ?? '');
    if (!mounted ||
        current == null ||
        current.scheme != _portal.scheme ||
        current.host != _portal.host ||
        current.port != _portal.port ||
        !RegExp(r'^/officer/cases?/[0-9]+/?$').hasMatch(current.path)) {
      return;
    }
    try {
      final payload = jsonDecode(message) as Map<String, dynamic>;
      final mime = payload['mime'] as String;
      final extension = switch (mime) {
        'application/pdf' => 'pdf',
        'image/png' => 'png',
        'image/jpeg' => 'jpg',
        'image/webp' => 'webp',
        _ => throw const FormatException('Unsupported evidence format'),
      };
      final fileName = (payload['filename'] as String).replaceAll(
        RegExp(r'[^a-zA-Z0-9 ._-]'),
        '_',
      );
      final name = fileName.toLowerCase().endsWith('.$extension')
          ? fileName
          : '$fileName.$extension';
      final bytes = base64Decode(payload['data'] as String);
      if (bytes.isEmpty || bytes.length > 10 * 1024 * 1024) return;
      final box = context.findRenderObject() as RenderBox?;
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile.fromData(bytes, mimeType: mime)],
          fileNameOverrides: [name],
          sharePositionOrigin: box == null
              ? null
              : box.localToGlobal(Offset.zero) & box.size,
        ),
      );
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not open the evidence file.')),
        );
      }
    }
  }

  Future<List<String>> _chooseEvidence(FileSelectorParams params) async {
    const evidence = XTypeGroup(
      label: 'Evidence',
      mimeTypes: ['image/*', 'application/pdf', 'text/plain', 'text/csv'],
      extensions: ['png', 'jpg', 'jpeg', 'webp', 'pdf', 'txt', 'csv'],
    );
    final List<XFile> files;
    if (params.mode == FileSelectorMode.openMultiple) {
      files = await openFiles(acceptedTypeGroups: [evidence]);
    } else {
      final file = await openFile(acceptedTypeGroups: [evidence]);
      files = [?file];
    }
    return files.map((file) {
      if (file.path.startsWith('content:') || file.path.startsWith('file:')) {
        return file.path;
      }
      return Uri.file(file.path).toString();
    }).toList();
  }

  bool _samePortal(Uri uri) =>
      uri.scheme == _portal.scheme &&
      uri.host == _portal.host &&
      uri.port == _portal.port;

  NavigationDecision _allowNavigation(NavigationRequest request) {
    final uri = Uri.tryParse(request.url);
    if (uri == null) return NavigationDecision.prevent;
    if (_samePortal(uri)) {
      return NavigationDecision.navigate;
    }
    if (uri.scheme == 'blob' && uri.path.startsWith('${_portal.origin}/')) {
      return NavigationDecision.navigate;
    }
    if (request.isMainFrame &&
        ['https', 'http', 'tel', 'mailto'].contains(uri.scheme)) {
      unawaited(_openExternal(uri));
    }
    return NavigationDecision.prevent;
  }

  Future<void> _openExternal(Uri uri) async {
    try {
      if (await launchUrl(uri, mode: LaunchMode.externalApplication)) return;
    } on PlatformException {
      // Show the same message when the device lacks a handler.
    }
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This device could not open that link.')),
      );
    }
  }

  Future<void> _refreshLocation(String? url) async {
    final page = url == null ? null : Uri.tryParse(url);
    if (page == null || !_samePortal(page)) return;
    final revision = ++_locationRevision;
    final canGoBack = await _controller.canGoBack();
    if (!mounted || revision != _locationRevision || _loadFailed) return;
    setState(() {
      _current = page;
      _requested = page;
      if (!page.queryParameters.containsKey('device_preview')) {
        _lastVisited[PortalPage.forPath(page.path)] = page;
      }
      _canGoBack = canGoBack;
    });
  }

  Future<void> _configureAssistant({bool openSettings = false}) async {
    try {
      await _channel.invokeMethod<void>('configure', {
        'apiUrl': _api.baseUrl,
        'demoUser': _api.demoUser,
      });
      if (openSettings) await _channel.invokeMethod<void>('openSettings');
    } on PlatformException catch (error) {
      if (openSettings && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              error.message ??
                  'Open Digital assistant app in Android Settings.',
            ),
          ),
        );
      }
    }
  }

  Future<void> _assistantSetup() async {
    var active = false;
    if (android) {
      try {
        active = await _channel.invokeMethod<bool>('isActive') ?? false;
      } on PlatformException {
        // The setup instructions remain available if status lookup fails.
      }
    }
    if (!mounted) return;
    final openSettings = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Screen scam assistant'),
        content: Text(
          '${active ? 'Cyber Suraksha is your default assistant.\n\n' : ''}'
          '1. On Android, open Default apps → Digital assistant app and select Cyber Suraksha.\n\n'
          '2. In another app, hold Home or use your phone’s configured assistant gesture or power shortcut.\n\n'
          '3. Ask a question. Turn on Include reviewed screen text to edit and send what Android shared.'
          '${android ? '' : '\n\nThe system overlay runs on Android.'}',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Done'),
          ),
          if (android)
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Open Android settings'),
            ),
        ],
      ),
    );
    if (openSettings == true && mounted) {
      await _configureAssistant(openSettings: true);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _loadDeadline?.cancel();
    unawaited(_voice?.dispose());
    _api.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final section = PortalPage.forPath(
      (_current ?? _requested ?? _portal).path,
    );
    return PopScope(
      canPop: !_canGoBack,
      onPopInvokedWithResult: (popped, _) {
        if (!popped && _canGoBack) unawaited(_controller.goBack());
      },
      child: Scaffold(
        appBar: AppBar(
          toolbarHeight: 48,
          leading: IconButton(
            tooltip: 'Back',
            onPressed: _canGoBack ? _controller.goBack : null,
            icon: const Icon(Icons.arrow_back),
          ),
          title: PopupMenuButton<PortalPage>(
            tooltip: 'Go to a section',
            initialValue: section,
            onSelected: _switchTo,
            itemBuilder: (_) => [
              for (final page in PortalPage.values)
                PopupMenuItem(
                  value: page,
                  child: ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(page.icon),
                    title: Text(page.label),
                    trailing: page == section
                        ? const Icon(Icons.check, size: 18)
                        : null,
                  ),
                ),
            ],
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: Text(section.label, overflow: TextOverflow.ellipsis),
                ),
                const Icon(Icons.expand_more),
              ],
            ),
          ),
          actions: [
            IconButton(
              onPressed: _assistantSetup,
              tooltip: 'Set up screen scam assistant',
              icon: const Icon(Icons.smart_toy_outlined),
            ),
            IconButton(
              onPressed: _retry,
              tooltip: 'Reload',
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        body: SafeArea(
          child: Stack(
            children: [
              WebViewWidget(controller: _controller),
              if (_loadFailed)
                ColoredBox(
                  color: Theme.of(context).scaffoldBackgroundColor,
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text(
                            'Could not load the Cyber Suraksha portal.',
                          ),
                          const SizedBox(height: 8),
                          const Text(
                            'For a local demo, connect this device to the same Wi-Fi as the computer running the portal.',
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 16),
                          FilledButton(
                            onPressed: _retry,
                            child: const Text('Try again'),
                          ),
                          TextButton(
                            onPressed: () => Navigator.push<void>(
                              context,
                              MaterialPageRoute(
                                builder: (_) => const CitizenHome(),
                              ),
                            ),
                            child: const Text('Open native citizen demo'),
                          ),
                        ],
                      ),
                    ),
                  ),
                )
              else if (_progress < 100 && _hasLoadedPage)
                Align(
                  alignment: Alignment.topCenter,
                  child: LinearProgressIndicator(
                    value: _progress == 0 ? null : _progress / 100,
                  ),
                )
              else if (_progress < 100)
                Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const CircularProgressIndicator(),
                      const SizedBox(height: 16),
                      Text(
                        'Connecting to Cyber Suraksha…',
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
