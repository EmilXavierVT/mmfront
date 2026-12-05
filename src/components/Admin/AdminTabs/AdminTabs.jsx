import { WorkspaceNavigation } from '../../Shared/WorkspaceNavigation.jsx';

const adminNavigation = [
  { id: 'overview', label: 'Overview', icon: 'overview' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'work', label: 'Business', icon: 'briefcase', sections: [
    { id: 'requests', label: 'Requests', icon: 'clipboard', description: 'Review and accept catering requests' },
    { id: 'invoicing', label: 'Invoicing', icon: 'receipt', description: 'Cleaning and Ungdomsøen invoices' },
    { id: 'products', label: 'Products', icon: 'cart', description: 'Browse and update your catalogue' },
    { id: 'history', label: 'History', icon: 'clock', description: 'Finished customer requests' },
  ] },
  { id: 'people', label: 'People', icon: 'people', sections: [
    { id: 'customers', label: 'Customers', icon: 'briefcase', description: 'Your e-conomic customer directory' },
    { id: 'cleaning-customers', label: 'Cleaning customers', icon: 'spray', description: 'Cleaning lists and visit checklists' },
    { id: 'users', label: 'Users', icon: 'people', description: 'Accounts, roles and request history' },
  ] },
  { id: 'more', label: 'More', icon: 'more', sections: [
    { id: 'email', label: 'Email', icon: 'mail', description: 'Write to a customer or user' },
    { id: 'cleaning-manager', label: 'Cleaning manager', icon: 'spray', to: '/cleaning-manager' },
    { id: 'youth-island', label: 'Ungdomsøen', icon: 'fork', to: '/youth-island' },
    { id: 'account', label: 'Account', icon: 'user', description: 'Your details, calendar links and password' },
  ] },
];

export function AdminTabs({ adminTab, onTabChange, user, onLogout }) {
  const items = adminNavigation.map(item => item.id === 'more' ? {
    ...item,
    content: <div className="workspace-sheet-account"><p>{user?.email}</p><button className="workspace-signout" type="button" onClick={onLogout}>Log out</button></div>,
  } : item);
  return <WorkspaceNavigation items={items} activeSection={adminTab} onSelect={onTabChange} label="Admin sections" />;
}
