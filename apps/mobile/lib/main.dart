// Flutter 3.50 temporarily deprecates the stable Material library during its
// package transition. Keep the supported Flutter SDK widgets until the
// replacement package is stable and compatible with this application.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const PamsApp());
}

class PamsApp extends StatelessWidget {
  const PamsApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'PAMS',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF4F46E5),
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: const Color(0xFFF7F8FC),
      ),
      home: const PamsHomePage(),
    );
  }
}

class PamsHomePage extends StatelessWidget {
  const PamsHomePage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('PAMS'),
        actions: [
          IconButton(
            tooltip: 'Connection status',
            onPressed: () {},
            icon: const Icon(Icons.cloud_off_outlined),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            'Polytechnic Academic Management System',
            style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
          ),
          const SizedBox(height: 8),
          Text(
            'Your college academic workspace.',
            style: Theme.of(context).textTheme.bodyLarge,
          ),
          const SizedBox(height: 24),
          const _ModuleTile(
            icon: Icons.account_balance_outlined,
            title: 'College setup',
            subtitle: 'Branches, semesters, students, teachers and subjects',
          ),
          const _ModuleTile(
            icon: Icons.calendar_month_outlined,
            title: 'Timetable',
            subtitle: 'Weekly theory and practical schedules',
          ),
          const _ModuleTile(
            icon: Icons.description_outlined,
            title: 'Question papers',
            subtitle: 'Question generation and Course Outcome mapping',
          ),
          const _ModuleTile(
            icon: Icons.grade_outlined,
            title: 'Marks',
            subtitle: 'Examination marks and academic calculations',
          ),
          const _ModuleTile(
            icon: Icons.fact_check_outlined,
            title: 'Attendance',
            subtitle: 'Manual attendance and teacher-reviewed scan workflow',
          ),
          const _ModuleTile(
            icon: Icons.analytics_outlined,
            title: 'Reports',
            subtitle: 'Academic, marks, attendance and CO reports',
          ),
          const SizedBox(height: 16),
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.info_outline),
                  SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      'Development foundation only. Sign-in, local storage, '
                      'offline synchronization and server integration are '
                      'not implemented yet.',
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ModuleTile extends StatelessWidget {
  const _ModuleTile({
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: ListTile(
        leading: CircleAvatar(
          child: Icon(icon),
        ),
        title: Text(
          title,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        subtitle: Text(subtitle),
        trailing: const Icon(Icons.chevron_right),
      ),
    );
  }
}
