import { Icon } from '../../Shared/Icon.jsx';
import { formatDate } from '../adminUtils.js';

export function OverviewPanel({ requests, events, users, products, loading, errors, onSelect, onSelectEvent }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const upcoming = events.filter(event => new Date(event.endDate || event.startDate) >= today);
  const stats = [
    { id: 'requests', label: 'Awaiting a reply', count: requests.length, icon: 'clipboard', source: 'requests' },
    { id: 'calendar', label: 'Upcoming events', count: upcoming.length, icon: 'calendar', source: 'events' },
    { id: 'users', label: 'Users', count: users.length, icon: 'people', source: 'users' },
    { id: 'products', label: 'Products', count: products.length, icon: 'cart', source: 'products' },
  ];

  return (
    <section className="admin-overview" aria-label="Admin overview">
      <div className="profile-section-head">
        <h2>Overview</h2>
      </div>
      <div className="admin-overview-stats">
        {stats.map(stat => (
          <button className="admin-overview-stat" type="button" key={stat.id} onClick={() => onSelect(stat.id)}>
            <Icon name={stat.icon} size={18} />
            <span>{stat.label}</span>
            <strong>{loading[stat.source] || errors[stat.source] ? '—' : stat.count}</strong>
          </button>
        ))}
      </div>
      {Object.entries(errors).filter(([, error]) => error).map(([source, error]) => <p className="form-error" role="alert" key={source}>{error}</p>)}
      <div className="admin-overview-upcoming">
        <div className="admin-overview-heading"><h3>Coming up</h3><button type="button" onClick={() => onSelect('calendar')}>View calendar</button></div>
        {loading.events && <p className="profile-empty" role="status">Loading events…</p>}
        {!loading.events && !errors.events && upcoming.length === 0 && <p className="profile-empty">No upcoming events. Your accepted requests and bookings will appear here.</p>}
        {upcoming.slice(0, 3).map(event => (
          <button className="admin-overview-event" type="button" key={event.key} onClick={() => onSelectEvent(event)}>
            <Icon name={event.kind === 'youthIsland' ? 'fork' : 'calendar'} />
            <span><strong>{event.booking?.customerName || event.request?.location || 'Catering request'}</strong><small>{formatDate(event.startDate)}</small></span>
            <Icon name="chev" size={18} />
          </button>
        ))}
      </div>
    </section>
  );
}
