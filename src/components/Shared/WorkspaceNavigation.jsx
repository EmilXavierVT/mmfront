import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon.jsx';
import './Workspace.css';

export function WorkspaceHeader({ title, user, onLogout }) {
  return (
    <header className="workspace-header">
      <div>
        <h1>{title}</h1>
        {user?.email && <p>{user.email}</p>}
      </div>
      {onLogout && (
        <button className="workspace-signout" type="button" aria-label="Log out" onClick={onLogout}>
          <Icon name="logout" size={18} />
          <span>Log out</span>
        </button>
      )}
    </header>
  );
}

export function WorkspaceNavigation({ items, activeSection, onSelect, label = 'Workspace sections' }) {
  const [openGroup, setOpenGroup] = useState(null);
  const dialog = useRef(null);
  const dialogId = useId();
  const group = items.find(item => item.id === openGroup);

  useEffect(() => {
    if (openGroup) dialog.current?.showModal();
    else dialog.current?.close();
  }, [openGroup]);

  function selectSection(id) {
    dialog.current?.close();
    setOpenGroup(null);
    onSelect(id);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  return (
    <>
      <nav className="workspace-navigation" aria-label={label}>
        {items.map(item => {
          const active = item.id === activeSection || item.sections?.some(section => section.id === activeSection);
          const contents = <><Icon name={item.icon || 'clipboard'} size={21} /><span>{item.label}</span></>;
          return item.to ? (
            <Link className="workspace-nav-item" to={item.to} key={item.id}>{contents}</Link>
          ) : (
            <button
              className={`workspace-nav-item ${active ? 'active' : ''}`}
              type="button"
              key={item.id}
              aria-current={active ? 'page' : undefined}
              aria-haspopup={item.sections ? 'dialog' : undefined}
              aria-expanded={item.sections ? openGroup === item.id : undefined}
              aria-controls={item.sections ? dialogId : undefined}
              onClick={() => item.sections ? setOpenGroup(item.id) : selectSection(item.id)}
            >
              {contents}
            </button>
          );
        })}
      </nav>
      <dialog
        className="workspace-sheet"
        ref={dialog}
        id={dialogId}
        aria-labelledby={`${dialogId}-title`}
        onClose={() => setOpenGroup(null)}
        onClick={event => { if (event.target === event.currentTarget) dialog.current.close(); }}
      >
        {group && (
          <div className="workspace-sheet-content">
            <div className="workspace-sheet-head">
              <h2 id={`${dialogId}-title`}>{group.label}</h2>
              <button className="workspace-icon-button" type="button" aria-label="Close sections" onClick={() => dialog.current.close()}>
                <Icon name="x" />
              </button>
            </div>
            <div className="workspace-sheet-links">
              {group.sections?.map(section => {
                const contents = <><Icon name={section.icon || 'clipboard'} /><span>{section.label}{section.description && <small>{section.description}</small>}</span><Icon name="chev" size={16} /></>;
                return section.to ? (
                  <Link className="workspace-sheet-link" to={section.to} key={section.id} onClick={() => dialog.current.close()}>{contents}</Link>
                ) : (
                  <button
                    className={`workspace-sheet-link ${activeSection === section.id ? 'active' : ''}`}
                    type="button"
                    key={section.id}
                    aria-current={activeSection === section.id ? 'page' : undefined}
                    onClick={() => selectSection(section.id)}
                  >{contents}</button>
                );
              })}
            </div>
            {group.content}
          </div>
        )}
      </dialog>
    </>
  );
}
