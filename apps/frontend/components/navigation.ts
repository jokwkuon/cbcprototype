export const navigation = [
  { group: 'Workspace', items: [
    { href: '/home', label: 'Home', icon: 'dashboard', routes: ['/dashboard', '/activities'] },
    { href: '/directory', label: 'Directory', icon: 'contacts', routes: ['/contacts', '/organizations', '/membership', '/programs', '/mentorship'] },
    { href: '/events', label: 'Events', icon: 'calendar', routes: [] },
    { href: '/files', label: 'Documents', icon: 'documents', routes: ['/documents'] },
    { href: '/analytics', label: 'Analytics', icon: 'reports', routes: ['/reports', '/giving', '/interests'] },
    { href: '/settings', label: 'Settings', icon: 'settings', routes: [] },
  ] },
];
