// ignore: deprecated_member_use
import 'package:flutter/material.dart';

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

  @override
  void didUpdateWidget(covariant PamsWorkspaceShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_selectedIndex >= widget.destinations.length) {
      _selectedIndex = 0;
    }
  }

  String get _role => (widget.user['role'] as String? ?? 'TEACHER').toUpperCase();

  String get _fullName =>
      (widget.user['fullName'] as String? ?? '').trim().isNotEmpty
          ? widget.user['fullName'] as String
          : (widget.user['email'] as String? ?? 'PAMS User');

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
              onDestinationSelected: (index) =>
                  setState(() => _selectedIndex = index),
              extended: width >= 1100,
              leading: Padding(
                padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 12),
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
            Expanded(child: current.builder(context)),
          ],
        ),
      );
    }

    return Scaffold(
      body: current.builder(context),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (index) =>
            setState(() => _selectedIndex = index),
        destinations: [
          for (final dest in destinations)
            NavigationDestination(
              icon: Icon(dest.icon),
              selectedIcon: Icon(dest.selectedIcon),
              label: dest.label,
            ),
        ],
      ),
    );
  }
}
