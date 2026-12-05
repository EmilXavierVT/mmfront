import { useEffect, useState } from 'react';
import { quoteRequestApi } from '../../api/requests.js';
import { ChangePasswordPanel } from '../Auth/ChangePasswordPanel.jsx';
import { AccountDetailsPanel } from './AccountDetailsPanel.jsx';
import { CleaningClientProfile } from './CleaningClientProfile.jsx';
import { Icon } from '../Shared/Icon.jsx';
import { WorkspaceHeader, WorkspaceNavigation } from '../Shared/WorkspaceNavigation.jsx';
import { RequestList } from './RequestList.jsx';

function StandardProfile({ user, onBook, onLogout, onUserUpdated }) {
  const [activeSection, setActiveSection] = useState('requests');
  const [requests, setRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [openRequestId, setOpenRequestId] = useState(null);
  const [requestProducts, setRequestProducts] = useState({});
  const id = user?.id || user?.userId;

  useEffect(() => {
    if (!id) {
      return;
    }

    let ignore = false;

    async function loadRequests() {
      setRequestsLoading(true);
      setRequestsError('');

      try {
        const data = await quoteRequestApi.getByUserId(id);
        if (!ignore) {
          setRequests(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        if (!ignore) {
          setRequestsError(err.message || 'Could not load your requests.');
        }
      } finally {
        if (!ignore) {
          setRequestsLoading(false);
        }
      }
    }

    loadRequests();

    return () => {
      ignore = true;
    };
  }, [id]);

  return (
    <main className="profile-page">
      <WorkspaceHeader title="Your account" user={user} onLogout={onLogout} />

      <WorkspaceNavigation
        items={[
          { id: 'requests', label: 'Requests', icon: 'clipboard' },
          { id: 'new', label: 'New request', icon: 'plus' },
          { id: 'account', label: 'Account', icon: 'user' },
        ]}
        activeSection={activeSection}
        onSelect={section => section === 'new' ? onBook() : setActiveSection(section)}
        label="Your account sections"
      />
      {activeSection === 'account' && (
        <section className="profile-grid profile-account-grid">
          <AccountDetailsPanel user={user} onUserUpdated={onUserUpdated} />
          <ChangePasswordPanel />
        </section>
      )}
      {activeSection === 'requests' && (
      <section className="profile-requests">
        <div className="profile-section-head">
          <div>
            <div className="section-eyebrow">Requests</div>
            <h2>Your requests</h2>
          </div>
          <button className="btn btn-blue" type="button" onClick={onBook}>
            New request <Icon name="plus" size={18} />
          </button>
        </div>

        {!id && (
          <div className="profile-empty">We could not find your id in the login session. Log out and log in again to refresh it.</div>
        )}

        {id && requestsLoading && (
          <div className="profile-empty">Loading requests...</div>
        )}

        {id && requestsError && (
          <div className="form-error">{requestsError}</div>
        )}

        {id && !requestsLoading && !requestsError && requests.length === 0 && (
          <div className="profile-empty">No requests yet. Your first one will show up here.</div>
        )}

        {requests.length > 0 && (
          <RequestList
            requests={requests}
            openRequestId={openRequestId}
            requestProducts={requestProducts}
            onOpenRequest={setOpenRequestId}
            onSetRequestProducts={setRequestProducts}
          />
        )}
      </section>
      )}
    </main>
  );
}

function YouthIslandProfile({ user, onLogout, onUserUpdated, onYouthIsland }) {
  return (
    <main className="profile-page">
      <WorkspaceHeader title="Din profil" user={user} onLogout={onLogout} />

      <section className="profile-grid">
        <AccountDetailsPanel user={user} onUserUpdated={onUserUpdated} />

        <div className="profile-panel accent">
          <span>Bestillinger</span>
          <h2>Ungdomsøen</h2>
          <p>Opret en ny bestilling, eller se alle tidligere og kommende bestillinger fra Ungdomsøen.</p>
          <button className="btn btn-primary" type="button" onClick={onYouthIsland}>
            Gå til bestillinger <Icon name="arrow" size={18} />
          </button>
        </div>
      </section>

      <section className="profile-grid profile-account-grid">
        <ChangePasswordPanel />
      </section>
    </main>
  );
}

export function Profile({ user, onBook, onLogout, onUserUpdated, onYouthIsland }) {
  const userRoles = [user?.role, ...(Array.isArray(user?.roles) ? user.roles : [])]
    .flatMap(value => String(value || '').split(','))
    .map(value => value.trim().replace(/^ROLE_/i, '').toUpperCase())
    .filter(Boolean);

  if (userRoles.includes('YOUTH_ISLAND')) {
    return (
      <YouthIslandProfile
        user={user}
        onLogout={onLogout}
        onUserUpdated={onUserUpdated}
        onYouthIsland={onYouthIsland}
      />
    );
  }

  if (userRoles.includes('CLEANING_CLIENT')) {
    return <CleaningClientProfile user={user} onLogout={onLogout} onUserUpdated={onUserUpdated} />;
  }

  return <StandardProfile user={user} onBook={onBook} onLogout={onLogout} onUserUpdated={onUserUpdated} />;
}
