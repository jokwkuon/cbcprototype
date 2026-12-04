export const navigation = [
  { group: 'Workspace', items: [
    { href: '/home', label: 'Home', icon: 'dashboard', routes: ['/dashboard', '/activities'] },
    { href: '/directory', label: 'Directory', icon: 'contacts', routes: ['/contacts', '/organizations', '/membership'] },
    { href: '/programs', label: 'Programs', icon: 'programs', routes: ['/mentorship'] },
    { href: '/events', label: 'Events', icon: 'calendar', routes: [] },
    { href: '/giving', label: 'Funding', icon: 'giving', routes: ['/interests'] },
    { href: '/files', label: 'Files', icon: 'documents', routes: ['/documents'] },
    { href: '/analytics', label: 'Analytics', icon: 'reports', routes: ['/reports'] },
    { href: '/settings', label: 'Settings', icon: 'settings', routes: [] },
  ] },
];
