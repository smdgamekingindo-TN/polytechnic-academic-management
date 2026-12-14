// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import 'attendance_draft_store.dart';
import 'marks_draft_store.dart';

class WorkspaceDestination {
  const WorkspaceDestination({
    required this.id,
    required this.label,
    required this.icon,
    required this.selectedIcon,
    required this.builder,
  });

  final String id;
  final String label;
  final IconData icon;
  final IconData selectedIcon;
  final WidgetBuilder builder;
}

class PamsWorkspaceShell extends StatefulWidget {
  const PamsWorkspaceShell({
    super.key,
    required this.user,
    required this.onSignOut,
    required this.destinations,
  });

  final Map<String, dynamic> user;
  final Future<void> Function() onSignOut;
  final List<WorkspaceDestination> destinations;

  @override
  State<PamsWorkspaceShell> createState() => _PamsWorkspaceShellState();
}

class _PamsWorkspaceShellState extends State<PamsWorkspaceShell> {
  int _selectedIndex = 0;
  final _attendanceStore = AttendanceDraftStore();
  final _marksStore = MarksDraftStore();
  int _pendingSyncCount = 0;
  int _blockedSyncCount = 0;

  @override
  void initState() {
    super.initState();
    _refreshSyncStatus();
  }

  @override
  void dispose() {
    _attendanceStore.close();
    _marksStore.close();
    super.dispose();
  }

  Future<void> _refreshSyncStatus() async {
    final userId = widget.user['id'] as String? ?? '';
    if (userId.isEmpty) return;
    try {
      final results = await Future.wait([
        _attendanceStore.pendingOutboxCount(userId),
        _attendanceStore.blockedOutboxCount(userId),
        _marksStore.pendingCount(userId),
        _marksStore.blockedCount(userId),
      ]);
      if (!mounted) return;
      setState(() {
        _pendingSyncCount = results[0] + results[2];
        _blockedSyncCount = results[1] + results[3];
      });
    } catch (_) {
      // Ignore if local SQLite is not initialized in unit tests.
    }
  }

  @override
  void didUpdateWidget(covariant PamsWorkspaceShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_selectedIndex >= widget.destinations.length) {
      _selectedIndex = 0;
    }
    _refreshSyncStatus();
  }

  String get _role =>
      (widget.user['role'] as String? ?? 'TEACHER').toUpperCase();

  String get _fullName =>
      (widget.user['fullName'] as String? ?? '').trim().isNotEmpty
          ? widget.user['fullName'] as String
          : (widget.user['email'] as String? ?? 'PAMS User');

  Widget _buildSyncBanner() {
    if (_pendingSyncCount == 0 && _blockedSyncCount == 0) {
      return const SizedBox.shrink();
    }
    final hasConflict = _blockedSyncCount > 0;
    return Material(
      color: hasConflict ? const Color(0xFFFEE2E2) : const Color(0xFFFEF3C7),
      child: InkWell(
        onTap: _refreshSyncStatus,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: Row(
            children: [
              Icon(
                hasConflict
                    ? Icons.warning_amber_rounded
                    : Icons.cloud_upload_outlined,
                size: 16,
                color: hasConflict
                    ? const Color(0xFF991B1B)
                    : const Color(0xFF92400E),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Offline Sync: $_pendingSyncCount pending • $_blockedSyncCount conflict(s) requiring review',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                    color: hasConflict
                        ? const Color(0xFF991B1B)
                        : const Color(0xFF92400E),
                  ),
                ),
              ),
              const Icon(Icons.refresh, size: 16),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final destinations = widget.destinations;
    if (destinations.isEmpty) {
      return const Scaffold(
        body: Center(child: Text('No workspaces available for this account.')),
      );
    }

    final current = destinations[_selectedIndex];
    final width = MediaQuery.sizeOf(context).width;
    final isDesktop = width >= 840;

    if (isDesktop) {
      return Scaffold(
        body: Row(
          children: [
            NavigationRail(
              selectedIndex: _selectedIndex,
              onDestinationSelected: (index) {
                setState(() => _selectedIndex = index);
                _refreshSyncStatus();
              },
              extended: width >= 1100,
              leading: Padding(
                padding:
                    const EdgeInsets.symmetric(vertical: 16, horizontal: 12),
                child: Column(
                  children: [
                    const Icon(
                      Icons.school_outlined,
                      size: 32,
                      color: Color(0xFF4F46E5),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'PAMS',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.bold,
                            color: const Color(0xFF4F46E5),
                          ),
                    ),
                    const SizedBox(height: 4),
                    Chip(
                      label: Text(_role, style: const TextStyle(fontSize: 11)),
                      visualDensity: VisualDensity.compact,
                    ),
                  ],
                ),
              ),
              trailing: Expanded(
                child: Align(
                  alignment: Alignment.bottomCenter,
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (width >= 1100)
                          Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 8,
                            ),
                            child: Text(
                              _fullName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ),
                        IconButton(
                          tooltip: 'Sign out',
                          icon: const Icon(Icons.logout_outlined),
                          onPressed: widget.onSignOut,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              destinations: [
                for (final dest in destinations)
                  NavigationRailDestination(
                    icon: Icon(dest.icon),
                    selectedIcon: Icon(dest.selectedIcon),
                    label: Text(dest.label),
                  ),
              ],
            ),
            const VerticalDivider(thickness: 1, width: 1),
            Expanded(
              child: Column(
                children: [
                  _buildSyncBanner(),
                  Expanded(child: current.builder(context)),
                ],
              ),
            ),
          ],
        ),
      );
    }

    final useOverflowMenu = destinations.length > 5;
    final primaryDestinations =
        useOverflowMenu ? destinations.sublist(0, 4) : destinations;
    final overflowDestinations = useOverflowMenu
        ? destinations.sublist(4)
        : const <WorkspaceDestination>[];
    final navSelectedIndex =
        useOverflowMenu && _selectedIndex >= 4 ? 4 : _selectedIndex;

    return Scaffold(
      body: Column(
        children: [
          _buildSyncBanner(),
          Expanded(child: current.builder(context)),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: navSelectedIndex,
        onDestinationSelected: (index) {
          if (useOverflowMenu && index == 4) {
            _showMoreDestinationsSheet(overflowDestinations);
            return;
          }
          setState(() => _selectedIndex = index);
          _refreshSyncStatus();
        },
        destinations: [
          for (final dest in primaryDestinations)
            NavigationDestination(
              icon: Icon(dest.icon),
              selectedIcon: Icon(dest.selectedIcon),
              label: dest.label,
            ),
          if (useOverflowMenu)
            const NavigationDestination(
              icon: Icon(Icons.apps_outlined),
              selectedIcon: Icon(Icons.apps),
              label: 'More',
            ),
        ],
      ),
    );
  }

  Future<void> _showMoreDestinationsSheet(
    List<WorkspaceDestination> overflowDestinations,
  ) async {
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.only(bottom: 16),
          children: [
            ListTile(
              leading: const CircleAvatar(
                backgroundColor: Color(0xFFEEF2FF),
                child: Icon(Icons.school_outlined, color: Color(0xFF4F46E5)),
              ),
              title: Text(_fullName),
              subtitle: Text('Role: $_role'),
              trailing: TextButton.icon(
                onPressed: () {
                  Navigator.of(sheetContext).pop();
                  widget.onSignOut();
                },
                icon: const Icon(Icons.logout_outlined, size: 18),
                label: const Text('Sign out'),
              ),
            ),
            const Divider(),
            for (var i = 0; i < overflowDestinations.length; i++)
              ListTile(
                leading: Icon(
                  _selectedIndex == i + 4
                      ? overflowDestinations[i].selectedIcon
                      : overflowDestinations[i].icon,
                  color:
                      _selectedIndex == i + 4 ? const Color(0xFF4F46E5) : null,
                ),
                title: Text(overflowDestinations[i].label),
                selected: _selectedIndex == i + 4,
                onTap: () {
                  Navigator.of(sheetContext).pop();
                  setState(() => _selectedIndex = i + 4);
                  _refreshSyncStatus();
                },
              ),
          ],
        ),
      ),
    );
  }
}
