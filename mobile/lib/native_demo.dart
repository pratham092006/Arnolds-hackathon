import 'package:file_selector/file_selector.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';

const ink = Color(0xff101630);

ThemeData portalTheme() => ThemeData(
  colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff4955b8)),
  scaffoldBackgroundColor: const Color(0xfff1f4fc),
  appBarTheme: const AppBarTheme(
    backgroundColor: Color(0xff202956),
    foregroundColor: Colors.white,
    elevation: 0,
  ),
  navigationBarTheme: const NavigationBarThemeData(
    backgroundColor: Color(0xfff9faff),
    indicatorColor: Color(0xffdce4ff),
  ),
  inputDecorationTheme: const InputDecorationTheme(
    border: OutlineInputBorder(),
    filled: true,
    fillColor: Colors.white,
  ),
);

String dateAndTime(BuildContext context, DateTime date) {
  final day = MaterialLocalizations.of(context).formatCompactDate(date);
  final time = TimeOfDay.fromDateTime(date).format(context);
  return '$day · $time';
}

String label(Object? value) {
  final words = (value ?? '').toString().replaceAll('_', ' ');
  return words.isEmpty ? '' : '${words[0].toUpperCase()}${words.substring(1)}';
}

class NativeDemoApp extends StatelessWidget {
  const NativeDemoApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Cyber Suraksha',
      debugShowCheckedModeBanner: false,
      theme: portalTheme(),
      home: const CitizenHome(),
    );
  }
}

class CitizenHome extends StatefulWidget {
  const CitizenHome({super.key});

  @override
  State<CitizenHome> createState() => _CitizenHomeState();
}

class _CitizenHomeState extends State<CitizenHome> {
  final api = CitizenApi();
  int selected = 0;
  @override
  void dispose() {
    api.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: ink,
        foregroundColor: Colors.white,
        title: const Text('Cyber Suraksha'),
        leading: const Icon(Icons.shield_outlined),
      ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: IndexedStack(
              index: selected,
              children: [
                PageBody(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(24),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(24),
                        gradient: const LinearGradient(
                          colors: [Color(0xff121934), Color(0xff5042a7)],
                          begin: Alignment.bottomLeft,
                          end: Alignment.topRight,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(
                            Icons.shield_outlined,
                            size: 32,
                            color: Color(0xffcceaff),
                          ),
                          const SizedBox(height: 16),
                          Text(
                            'Get help with cyber fraud',
                            style: Theme.of(context).textTheme.headlineMedium
                                ?.copyWith(
                                  color: Colors.white,
                                  fontWeight: FontWeight.bold,
                                ),
                          ),
                          const SizedBox(height: 10),
                          const Text(
                            'Check a suspicious message, file a complaint, or follow an existing case.',
                            style: TextStyle(
                              color: Color(0xffe0e7ff),
                              height: 1.45,
                            ),
                          ),
                        ],
                      ),
                    ),
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final width = (constraints.maxWidth - 12) / 2;
                        return Wrap(
                          spacing: 12,
                          runSpacing: 12,
                          children: [
                            for (final (
                                  index,
                                  title,
                                  subtitle,
                                  icon,
                                  background,
                                  foreground,
                                )
                                in const [
                                  (
                                    0,
                                    'Financial fraud',
                                    'Call 1930',
                                    Icons.phone_in_talk_outlined,
                                    Color(0xff9e2a46),
                                    Colors.white,
                                  ),
                                  (
                                    2,
                                    'File a complaint',
                                    'Describe what happened',
                                    Icons.edit_document,
                                    Color(0xffe4ecff),
                                    Color(0xff233e85),
                                  ),
                                  (
                                    1,
                                    'Check for a scam',
                                    'Check a message or link',
                                    Icons.search,
                                    Color(0xffede5ff),
                                    Color(0xff493187),
                                  ),
                                  (
                                    3,
                                    'My complaints',
                                    'View case status',
                                    Icons.fact_check_outlined,
                                    Color(0xffdff4f5),
                                    Color(0xff155567),
                                  ),
                                ])
                              SizedBox(
                                width: width,
                                child: Material(
                                  color: background,
                                  borderRadius: BorderRadius.circular(18),
                                  clipBehavior: Clip.antiAlias,
                                  child: InkWell(
                                    onTap: index == 0
                                        ? () => launchUrl(
                                            Uri(scheme: 'tel', path: '1930'),
                                          )
                                        : () =>
                                              setState(() => selected = index),
                                    child: ConstrainedBox(
                                      constraints: const BoxConstraints(
                                        minHeight: 136,
                                      ),
                                      child: Padding(
                                        padding: const EdgeInsets.all(14),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Icon(icon, color: foreground),
                                            const SizedBox(height: 10),
                                            Text(
                                              title,
                                              style: TextStyle(
                                                fontWeight: FontWeight.bold,
                                                color: foreground,
                                              ),
                                            ),
                                            const SizedBox(height: 4),
                                            Text(
                                              subtitle,
                                              style: TextStyle(
                                                color: foreground,
                                                fontSize: 13,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        );
                      },
                    ),
                    const Text('Local demo · Use synthetic information.'),
                  ],
                ),
                ScamCheck(api: api),
                Report(
                  api: api,
                  onFiled: () {
                    setState(() => selected = 3);
                  },
                ),
                Complaints(api: api, active: selected == 3),
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: selected,
        onDestinationSelected: (index) => setState(() => selected = index),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.search), label: 'Check'),
          NavigationDestination(
            icon: Icon(Icons.edit_document),
            label: 'Report',
          ),
          NavigationDestination(
            icon: Icon(Icons.fact_check_outlined),
            label: 'Track',
          ),
        ],
      ),
    );
  }
}

class PageBody extends StatelessWidget {
  const PageBody({super.key, required this.children, this.eager = false});
  final List<Widget> children;
  final bool eager;

  @override
  Widget build(BuildContext context) {
    const padding = EdgeInsets.all(20);
    final items = [
      for (final child in children)
        Padding(padding: const EdgeInsets.only(bottom: 14), child: child),
    ];
    if (eager) {
      return SingleChildScrollView(
        padding: padding,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: items,
        ),
      );
    }
    return ListView(padding: padding, children: items);
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.title, {super.key});
  final String title;

  @override
  Widget build(BuildContext context) => Text(
    title,
    style: Theme.of(context).textTheme.headlineSmall
        ?.copyWith(fontWeight: FontWeight.w700, color: ink),
  );
}

class ErrorText extends StatelessWidget {
  const ErrorText(this.error, {super.key});
  final Object error;

  @override
  Widget build(BuildContext context) => Text(
    error.toString(),
    style: TextStyle(color: Theme.of(context).colorScheme.error),
  );
}

class ScamCheck extends StatefulWidget {
  const ScamCheck({super.key, required this.api});
  final CitizenApi api;

  @override
  State<ScamCheck> createState() => _ScamCheckState();
}

class _ScamCheckState extends State<ScamCheck> {
  final query = TextEditingController();
  bool busy = false;
  Json? result;
  Object? error;

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  Future<void> check() async {
    final input = query.text.trim();
    if (input.length < 3) {
      setState(() => error = 'Enter at least 3 characters.');
      return;
    }
    setState(() {
      busy = true;
      error = null;
      result = null;
    });
    try {
      final data = await widget.api.request(
        '/checker/check',
        body: {'text': input},
      ) as Json;
      if (mounted) setState(() => result = data);
    } catch (e) {
      if (mounted) setState(() => error = e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = result;
    final verdict = switch (data?['verdict']) {
      'reported_scam' => 'Reported scam',
      'suspicious' => 'Suspicious activity detected',
      _ => 'No warning found',
    };
    return PageBody(
      children: [
        const SectionTitle('Check for a scam'),
        TextField(
          controller: query,
          enabled: !busy,
          maxLines: 5,
          maxLength: 8000,
          decoration: const InputDecoration(
            labelText: 'Message, URL, phone, or UPI ID',
            alignLabelWithHint: true,
          ),
        ),
        FilledButton.icon(
          onPressed: busy ? null : check,
          icon: const Icon(Icons.search),
          label: Text(busy ? 'Checking…' : 'Check'),
        ),
        if (error != null) ErrorText(error!),
        if (data != null)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(verdict, style: Theme.of(context).textTheme.titleLarge),
                  if (data['verdict'] == 'safe')
                    const Text(
                      'Verify the sender independently before sharing money or personal information.',
                    ),
                  for (final reason in data['reasons'] as List)
                    Text('• $reason'),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class Report extends StatefulWidget {
  const Report({super.key, required this.api, required this.onFiled});
  final CitizenApi api;
  final VoidCallback onFiled;

  @override
  State<Report> createState() => _ReportState();
}

class _ReportState extends State<Report> {
  final form = GlobalKey<FormState>();
  final narrative = TextEditingController();
  final amount = TextEditingController();
  final pincode = TextEditingController();
  final bank = TextEditingController();
  final utr = TextEditingController();
  final evidence = <Json>[];
  DateTime? transaction;
  bool busy = false;
  Object? error;
  String? classification;

  @override
  void dispose() {
    for (final controller in [narrative, amount, pincode, bank, utr]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> perform(Future<void> Function() action) async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await action();
    } catch (e) {
      if (mounted) setState(() => error = e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> attach() => perform(() async {
    final file = await openFile(
      acceptedTypeGroups: const [
        XTypeGroup(
          label: 'Evidence',
          extensions: ['png', 'jpeg', 'jpg', 'webp', 'pdf'],
          mimeTypes: [
            'image/png',
            'image/jpeg',
            'image/webp',
            'application/pdf',
          ],
          uniformTypeIdentifiers: [
            'public.png',
            'public.jpeg',
            'org.webmproject.webp',
            'com.adobe.pdf',
          ],
        ),
      ],
    );
    if (file == null || !mounted) return;
    final uploaded = await widget.api.upload(file);
    if (mounted) setState(() => evidence.add(uploaded));
  });

  Future<void> suggest() => perform(() async {
    final story = narrative.text.trim();
    if (story.length < 10) {
      throw const ApiException(
        'Describe what happened in at least 10 characters.',
      );
    }
    final data =
        await widget.api.request('/ai/classify', body: {'text': story}) as Json;
    if (mounted) {
      setState(() => classification = data['subcategory_label'] as String);
    }
  });

  Future<void> chooseTransaction() async {
    final now = DateTime.now();
    final day = await showDatePicker(
      context: context,
      initialDate: transaction ?? now,
      firstDate: DateTime(2000),
      lastDate: now,
    );
    if (day == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(transaction ?? now),
    );
    if (time == null || !mounted) return;
    final picked = DateTime(
      day.year,
      day.month,
      day.day,
      time.hour,
      time.minute,
    );
    if (picked.isAfter(DateTime.now())) {
      setState(() => error = 'Transaction time must be in the past.');
      return;
    }
    setState(() {
      error = null;
      transaction = picked;
    });
  }

  Future<void> submit() async {
    if (!form.currentState!.validate()) return;
    await perform(() async {
      final bankName = bank.text.trim();
      final reference = utr.text.trim();
      final story = [
        narrative.text.trim(),
        if (bankName.isNotEmpty) 'Bank: $bankName',
        if (reference.isNotEmpty) 'UTR: $reference',
      ].join('\n');
      if (story.length > 8000) {
        throw const ApiException(
          'The report including bank details must be at most 8,000 characters.',
        );
      }
      final created = await widget.api.request(
        '/complaints',
        body: {
          'narrative': story,
          'language': 'en',
          'amount_lost': double.tryParse(amount.text.trim()) ?? 0,
          if (pincode.text.trim().isNotEmpty) 'pincode': pincode.text.trim(),
          if (transaction != null)
            'transaction_at': transaction!.toUtc().toIso8601String(),
          'evidence_ids': evidence.map((file) => file['id']).toList(),
        },
      ) as Json;
      if (!mounted) return;
      for (final controller in [narrative, amount, pincode, bank, utr]) {
        controller.clear();
      }
      setState(() {
        transaction = null;
        classification = null;
        evidence.clear();
      });
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Complaint filed'),
          content: SelectableText(
            'Acknowledgement number\n${created['ack_no']}',
          ),
          actions: [
            TextButton(
              onPressed: () {
                Clipboard.setData(
                  ClipboardData(text: created['ack_no'] as String),
                );
              },
              child: const Text('Copy number'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('View complaints'),
            ),
          ],
        ),
      );
      if (mounted) widget.onFiled();
    });
  }

  @override
  Widget build(BuildContext context) {
    return Form(
      key: form,
      child: PageBody(
        eager: true,
        children: [
          const SectionTitle('File a complaint'),
          TextFormField(
            controller: narrative,
            enabled: !busy,
            minLines: 4,
            maxLines: 8,
            maxLength: 8000,
            decoration: const InputDecoration(
              labelText: 'What happened?',
              alignLabelWithHint: true,
            ),
            onChanged: (_) {
              if (classification != null) setState(() => classification = null);
            },
            validator: (value) => (value ?? '').trim().length < 10
                ? 'Enter at least 10 characters.'
                : null,
          ),
          OutlinedButton.icon(
            onPressed: busy ? null : suggest,
            icon: const Icon(Icons.category_outlined),
            label: const Text('Suggest a category'),
          ),
          if (classification != null)
            Text('Suggested category: $classification'),
          TextFormField(
            controller: amount,
            enabled: !busy,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(
              labelText: 'Amount lost (₹, optional)',
            ),
            validator: (value) {
              final text = value?.trim() ?? '';
              if (text.isEmpty) return null;
              final number = double.tryParse(text);
              return number == null || !number.isFinite || number < 0
                  ? 'Enter a valid amount.'
                  : null;
            },
          ),
          TextFormField(
            controller: pincode,
            enabled: !busy,
            keyboardType: TextInputType.number,
            maxLength: 6,
            decoration: const InputDecoration(labelText: 'Pincode (optional)'),
            validator: (value) {
              final text = value?.trim() ?? '';
              return text.isEmpty || RegExp(r'^[1-9][0-9]{5}$').hasMatch(text)
                  ? null
                  : 'Enter a six-digit pincode.';
            },
          ),
          TextField(
            controller: bank,
            enabled: !busy,
            maxLength: 120,
            decoration: const InputDecoration(
              labelText: 'Bank name (optional)',
            ),
          ),
          TextField(
            controller: utr,
            enabled: !busy,
            maxLength: 80,
            decoration: const InputDecoration(
              labelText: 'Transaction reference (optional)',
            ),
          ),
          OutlinedButton.icon(
            onPressed: busy ? null : chooseTransaction,
            icon: const Icon(Icons.schedule),
            label: Text(
              transaction == null
                  ? 'Add transaction date and time'
                  : dateAndTime(context, transaction!),
            ),
          ),
          if (transaction != null)
            TextButton(
              onPressed: busy ? null : () => setState(() => transaction = null),
              child: const Text('Remove transaction time'),
            ),
          OutlinedButton.icon(
            onPressed: busy ? null : attach,
            icon: const Icon(Icons.attach_file),
            label: const Text('Attach evidence'),
          ),
          for (final file in evidence)
            ListTile(
              title: Text(file['file_name']?.toString() ?? 'Evidence'),
              subtitle: file['ocr_warning'] == null
                  ? null
                  : Text(file['ocr_warning'].toString()),
              leading: const Icon(Icons.description_outlined),
              trailing: IconButton(
                onPressed: busy
                    ? null
                    : () => setState(() => evidence.remove(file)),
                icon: const Icon(Icons.close),
                tooltip: 'Remove attachment',
              ),
            ),
          if (busy) const LinearProgressIndicator(),
          if (error != null) ErrorText(error!),
          FilledButton(
            onPressed: busy ? null : submit,
            child: const Text('Submit complaint'),
          ),
        ],
      ),
    );
  }
}

class Complaints extends StatefulWidget {
  const Complaints({super.key, required this.api, required this.active});
  final CitizenApi api;
  final bool active;

  @override
  State<Complaints> createState() => _ComplaintsState();
}

class _ComplaintsState extends State<Complaints> {
  Future<List<Json>>? cases;
  String filter = '';

  @override
  void didUpdateWidget(covariant Complaints oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.active && !oldWidget.active) cases = load();
  }

  Future<List<Json>> load() async =>
      (await widget.api.request('/complaints') as List).cast<Json>();

  Future<void> open(Json row) async {
    await Navigator.push<void>(
      context,
      MaterialPageRoute(
        builder: (_) => ComplaintDetails(api: widget.api, initial: row),
      ),
    );
    if (mounted) setState(() => cases = load());
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<List<Json>>(
    future: cases,
    builder: (context, snapshot) {
      final rows = snapshot.data ?? [];
      final matches = rows.where(
        (row) => row['ack_no'].toString().toLowerCase().contains(filter),
      );
      return PageBody(
        children: [
          const SectionTitle('My complaints'),
          TextField(
            onChanged: (text) =>
                setState(() => filter = text.trim().toLowerCase()),
            decoration: const InputDecoration(
              labelText: 'Find by acknowledgement number',
              prefixIcon: Icon(Icons.search),
            ),
          ),
          OutlinedButton.icon(
            onPressed: () => setState(() => cases = load()),
            icon: const Icon(Icons.refresh),
            label: const Text('Refresh'),
          ),
          if (snapshot.connectionState == ConnectionState.waiting)
            const LinearProgressIndicator()
          else if (snapshot.hasError)
            ErrorText(snapshot.error!)
          else if (rows.isEmpty)
            const Text('No complaints filed for this account.')
          else if (matches.isEmpty)
            const Text('No matching acknowledgement number.')
          else
            for (final row in matches)
              Card(
                child: ListTile(
                  title: Text(row['ack_no'].toString()),
                  subtitle: Text(
                    '${label(row['status'])} · ${row['subcategory_label']}',
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => open(row),
                ),
              ),
        ],
      );
    },
  );
}

class ComplaintDetails extends StatefulWidget {
  const ComplaintDetails({super.key, required this.api, required this.initial});
  final CitizenApi api;
  final Json initial;

  @override
  State<ComplaintDetails> createState() => _ComplaintDetailsState();
}

class _ComplaintDetailsState extends State<ComplaintDetails> {
  late Json data = widget.initial;
  bool busy = false;
  Object? error;

  Future<void> update([String suffix = '', Json? body]) async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final updated = await widget.api.request(
        '/complaints/${data['id']}$suffix',
        body: body,
      ) as Json;
      if (mounted) setState(() => data = updated);
    } catch (e) {
      if (mounted) setState(() => error = e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> prompt({
    required String title,
    required String endpoint,
    required String field,
    required int minimum,
    required int maximum,
  }) async {
    var text = '';
    final form = GlobalKey<FormState>();
    final answer = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Form(
          key: form,
          child: TextFormField(
            autofocus: true,
            maxLines: 4,
            maxLength: maximum,
            onChanged: (value) => text = value.trim(),
            validator: (_) => text.length < minimum
                ? 'Enter at least $minimum characters.'
                : null,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              if (form.currentState!.validate()) Navigator.pop(context, text);
            },
            child: const Text('Send'),
          ),
        ],
      ),
    );
    if (answer != null && mounted) await update(endpoint, {field: answer});
  }

  String timestamp(BuildContext context, Object? raw) {
    if (raw is! String) return '';
    final date = DateTime.tryParse(
      RegExp(r'(Z|[+-]\d{2}:\d{2})$').hasMatch(raw) ? raw : '${raw}Z',
    )?.toLocal();
    if (date == null) return '';
    return dateAndTime(context, date);
  }

  @override
  Widget build(BuildContext context) {
    final sla = data['sla'] as Json;
    final hold = data['bank_hold'] as Json?;
    final events = (data['events'] as List).cast<Json>().reversed;
    return Scaffold(
      appBar: AppBar(
        title: Text(data['ack_no'].toString()),
        actions: [
          IconButton(
            onPressed: busy ? null : () => update(),
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh complaint',
          ),
        ],
      ),
      body: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: PageBody(
            children: [
              SectionTitle(label(data['status'])),
              Text('${data['subcategory_label']} · ${data['owner_label']}'),
              if (sla['paused'] == true)
                const Text('Response deadline paused')
              else if (sla['due_at'] != null)
                Text('Response deadline: ${timestamp(context, sla['due_at'])}'),
              if (hold != null)
                Text('Simulated bank hold: ${label(hold['status'])}'),
              if (busy) const LinearProgressIndicator(),
              if (error != null) ErrorText(error!),
              if (data['status'] == 'info_requested')
                FilledButton(
                  onPressed: busy
                      ? null
                      : () => prompt(
                          title: 'Provide information',
                          endpoint: '/info',
                          field: 'note',
                          minimum: 3,
                          maximum: 4000,
                        ),
                  child: const Text('Provide information'),
                ),
              if (data['can_request_escalation'] == true)
                OutlinedButton(
                  onPressed: busy
                      ? null
                      : () => prompt(
                          title: 'Request escalation',
                          endpoint: '/escalate',
                          field: 'reason',
                          minimum: 5,
                          maximum: 1000,
                        ),
                  child: const Text('Request escalation'),
                ),
              const SectionTitle('Case activity'),
              if (events.isEmpty) const Text('No activity recorded.'),
              for (final event in events)
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.history),
                    title: Text(label(event['action_code'])),
                    subtitle: Text(
                      [
                        timestamp(context, event['created_at']),
                        if (event['note'] != null) event['note'],
                      ].join('\n'),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
