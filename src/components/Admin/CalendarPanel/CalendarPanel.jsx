import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../Shared/Icon.jsx';
import { buildYouthCalendarSchedule } from '../../../lib/youthIslandOrder.js';
import { formatCalendarDay, formatCalendarMonth, formatDate, getDateKey, getProductDescription, getProductName, getRequester, getStatus } from '../adminUtils.js';

function getEventTitle(event) {
  if (event?.kind === 'youthIsland') {
    return event.booking?.customerName || 'Ungdomsøen booking';
  }

  return event?.request?.location || 'No location';
}

function formatDuration(startValue, endValue) {
  if (!startValue || !endValue) return null;
  const start = new Date(startValue);
  const end = new Date(endValue);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;

  const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (hours === 0) return `${remainingMinutes} min`;
  if (remainingMinutes === 0) return `${hours} h`;
  return `${hours} h ${remainingMinutes} min`;
}

function getEventSubtitle(event) {
  if (event?.kind === 'youthIsland') {
    return [
      'Ungdomsøen',
      formatDuration(event.startDate, event.endDate),
    ].filter(Boolean).join(' · ');
  }

  return getRequester(event?.request);
}

export function CalendarPanel({
  calendarEvents,
  selectedCalendarEvent,
  selectedCalendarProductsState,
  requestsLoading,
  requestsError,
  displayedCalendarCursor,
  calendarDays,
  calendarEventsByDay,
  onRefresh,
  onMoveMonth,
  onToday,
  onSelectEvent,
}) {
  const [dayCursor, setDayCursor] = useState(null);
  const detail = useRef(null);
  const selectedEventKey = selectedCalendarEvent?.key;
  useEffect(() => {
    if (selectedEventKey && window.matchMedia('(max-width: 1050px)').matches) {
      detail.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }, [selectedEventKey]);
  const monthKey = getDateKey(displayedCalendarCursor).slice(0, 7);
  const eventDayKey = selectedCalendarEvent ? getDateKey(selectedCalendarEvent.startDate) : '';
  const selectedDayKey = dayCursor?.startsWith(monthKey) ? dayCursor
    : eventDayKey.startsWith(monthKey) ? eventDayKey : getDateKey(displayedCalendarCursor);
  const dayEvents = calendarEventsByDay[selectedDayKey] || [];
  const todayKey = getDateKey(new Date());
  const monthEvents = calendarEvents.filter(event => getDateKey(event.startDate).startsWith(monthKey));
  const selectedCalendarRequest = selectedCalendarEvent?.kind === 'request' ? selectedCalendarEvent.request : null;
  const selectedYouthIslandBooking = selectedCalendarEvent?.kind === 'youthIsland' ? selectedCalendarEvent.booking : null;

  function selectDay(key) {
    setDayCursor(key);
    onSelectEvent(null);
    if (!key.startsWith(monthKey)) onMoveMonth(key.slice(0, 7) < monthKey ? -1 : 1);
  }

  function moveMonth(direction) {
    setDayCursor(null);
    onSelectEvent(null);
    onMoveMonth(direction);
  }

  return (
    <section className="profile-requests admin-calendar">
      <div className="profile-section-head">
        <div><h2>Calendar</h2><p className="workspace-description">{monthEvents.length} event{monthEvents.length === 1 ? '' : 's'} this month</p></div>
        <button className="btn btn-blue" type="button" onClick={onRefresh} disabled={requestsLoading}>Refresh <Icon name="refresh" size={18} /></button>
      </div>
      {requestsLoading && <p className="calendar-loading" role="status">Updating calendar…</p>}
      {requestsError && <div className="form-error" role="alert">{requestsError}</div>}
      <div className="admin-calendar-layout">
        <div className="calendar-main">
          <section className="admin-calendar-board" aria-label="Accepted request and Ungdomsøen booking calendar">
            <div className="admin-calendar-head">
              <h3 aria-live="polite">{formatCalendarMonth(displayedCalendarCursor)}</h3>
              <div className="calendar-month-actions">
                <button className="calendar-today" type="button" onClick={() => { setDayCursor(null); onSelectEvent(null); onToday(); }}>Today</button>
                <button className="admin-calendar-nav" type="button" onClick={() => moveMonth(-1)} aria-label="Previous month"><Icon name="chevL" size={18} /></button>
                <button className="admin-calendar-nav" type="button" onClick={() => moveMonth(1)} aria-label="Next month"><Icon name="chev" size={18} /></button>
              </div>
            </div>
            <div className="calendar-legend"><span className="catering">Catering</span><span className="youth-island">Ungdomsøen</span></div>
            <div className="admin-calendar-weekdays" aria-hidden="true">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <span key={index}>{day}</span>)}</div>
            <div className="admin-calendar-grid">
              {calendarDays.slice(0, calendarDays[35]?.inMonth ? 42 : 35).map(day => {
                const events = calendarEventsByDay[day.key] || [];
                return (
                  <div className={`admin-calendar-day ${day.inMonth ? '' : 'muted'} ${day.key === selectedDayKey ? 'selected-day' : ''}`} key={day.key}>
                    <button className={`admin-calendar-date ${day.key === todayKey ? 'today' : ''}`} type="button" aria-label={`${formatCalendarDay(day.date)}, ${events.length} events`} aria-pressed={day.key === selectedDayKey} aria-current={day.key === todayKey ? 'date' : undefined} onClick={() => selectDay(day.key)}>
                      {day.date.getDate()}
                      <span className="calendar-day-markers" aria-hidden="true">{events.slice(0, 3).map(event => <i className={event.kind === 'youthIsland' ? 'youth-island' : 'catering'} key={event.key} />)}</span>
                    </button>
                    <div className="admin-calendar-events">{events.map(event => (
                      <button className={`admin-calendar-event ${selectedCalendarEvent?.key === event.key ? 'selected' : ''} ${event.kind === 'youthIsland' ? 'youth-island' : ''}`} type="button" key={event.key} aria-pressed={selectedCalendarEvent?.key === event.key} onClick={() => { selectDay(day.key); onSelectEvent(event.key); }}>
                        <strong>{getEventTitle(event)}</strong><small>{getEventSubtitle(event)}</small>
                      </button>
                    ))}</div>
                  </div>
                );
              })}
            </div>
          </section>
          <section className="calendar-agenda" aria-label="Events for selected day">
            <div className="calendar-agenda-head"><h3>{formatCalendarDay(selectedDayKey)}</h3><span>{dayEvents.length} event{dayEvents.length === 1 ? '' : 's'}</span></div>
            {dayEvents.length === 0 && <p className="calendar-agenda-empty">No events planned for this day.</p>}
            {dayEvents.map(event => (
              <button className={`calendar-agenda-event ${selectedCalendarEvent?.key === event.key ? 'selected' : ''}`} key={event.key} type="button" aria-pressed={selectedCalendarEvent?.key === event.key} onClick={() => onSelectEvent(event.key)}>
                <span className={`calendar-agenda-time ${event.kind === 'youthIsland' ? 'youth-island' : ''}`}>{new Intl.DateTimeFormat('en-DK', { hour: '2-digit', minute: '2-digit' }).format(new Date(event.startDate))}</span>
                <span><strong>{getEventTitle(event)}</strong><small>{getEventSubtitle(event)}</small></span><Icon name="chev" size={16} />
              </button>
            ))}
          </section>
        </div>
              <article ref={detail} className={`admin-request-detail admin-calendar-detail ${selectedCalendarEvent ? 'has-selection' : ''}`}>
                {selectedCalendarEvent && <button className="calendar-close-detail workspace-icon-button" type="button" aria-label="Close event details" onClick={() => onSelectEvent(null)}><Icon name="x" size={18} /></button>}
                {selectedCalendarRequest ? (
                  <>
                    <div className="admin-detail-head">
                      <div>
                        <span>Event overview</span>
                        <h3>{selectedCalendarRequest.location || 'No location'}</h3>
                      </div>
                      <div className="admin-status-pill">{getStatus(selectedCalendarRequest)}</div>
                    </div>

                    <dl className="admin-detail-grid">
                      <div>
                        <dt>ID</dt>
                        <dd>{selectedCalendarRequest.id || 'None'}</dd>
                      </div>
                      <div>
                        <dt>Email</dt>
                        <dd>{getRequester(selectedCalendarRequest)}</dd>
                      </div>
                      <div>
                        <dt>Location</dt>
                        <dd>{selectedCalendarRequest.location || 'None'}</dd>
                      </div>
                      <div>
                        <dt>Event day</dt>
                        <dd>{formatCalendarDay(selectedCalendarRequest.startDate)}</dd>
                      </div>
                      <div>
                        <dt>Start</dt>
                        <dd>{formatDate(selectedCalendarRequest.startDate)}</dd>
                      </div>
                      <div>
                        <dt>End</dt>
                        <dd>{formatDate(selectedCalendarRequest.endDate)}</dd>
                      </div>
                    </dl>

                    <div className="admin-detail-section">
                      <h4>Products</h4>
                      {selectedCalendarProductsState.loading && <div className="request-products-state">Loading products...</div>}
                      {selectedCalendarProductsState.error && <div className="request-products-state error">{selectedCalendarProductsState.error}</div>}
                      {!selectedCalendarProductsState.loading && !selectedCalendarProductsState.error && selectedCalendarProductsState.items.length === 0 && (
                        <div className="request-products-state">No products attached to this request.</div>
                      )}
                      {selectedCalendarProductsState.items.length > 0 && (
                        <ul className="admin-product-list">
                          {selectedCalendarProductsState.items.map((item, index) => (
                            <li key={item.id || `${item.productId || getProductName(item)}-${index}`}>
                              <div>
                                <strong>{getProductName(item)}</strong>
                                {getProductDescription(item) && <small>{getProductDescription(item)}</small>}
                              </div>
                              <span>{item.amount || item.quantity || 1}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                ) : selectedYouthIslandBooking ? (
                  <>
                    <div className="admin-detail-head">
                      <div>
                        <span>Ungdomsøen booking</span>
                        <h3>{selectedYouthIslandBooking.customerName || 'No title'}</h3>
                      </div>
                      <div className="admin-status-pill youth-island">YI</div>
                    </div>

                    <dl className="admin-detail-grid">
                      <div>
                        <dt>ID</dt>
                        <dd>{selectedYouthIslandBooking.id || 'None'}</dd>
                      </div>
                      <div>
                        <dt>Event day</dt>
                        <dd>{formatCalendarDay(selectedCalendarEvent.startDate)}</dd>
                      </div>
                      <div>
                        <dt>Start</dt>
                        <dd>{formatDate(selectedCalendarEvent.startDate)}</dd>
                      </div>
                      <div>
                        <dt>End</dt>
                        <dd>{formatDate(selectedCalendarEvent.endDate)}</dd>
                      </div>
                      <div>
                        <dt>Duration</dt>
                        <dd>{formatDuration(selectedCalendarEvent.startDate, selectedCalendarEvent.endDate) || 'None'}</dd>
                      </div>
                      <div>
                        <dt>Order date</dt>
                        <dd>{selectedYouthIslandBooking.orderDate ? formatCalendarDay(selectedYouthIslandBooking.orderDate) : 'None'}</dd>
                      </div>
                      <div>
                        <dt>Spectra</dt>
                        <dd>{selectedYouthIslandBooking.spectraReservationNumber || 'None'}</dd>
                      </div>
                      <div>
                        <dt>Location</dt>
                        <dd>{selectedYouthIslandBooking.location || 'None'}</dd>
                      </div>
                      <div>
                        <dt>Allergies</dt>
                        <dd>{selectedYouthIslandBooking.allergies || 'None'}</dd>
                      </div>
                      <div>
                        <dt>Snack trays</dt>
                        <dd>{selectedYouthIslandBooking.snackTrayCount || 0}</dd>
                      </div>
                      <div>
                        <dt>Ordered by</dt>
                        <dd>{selectedYouthIslandBooking.orderedByName || selectedYouthIslandBooking.orderedByEmail || 'None'}</dd>
                      </div>
                    </dl>

                    <div className="admin-detail-section">
                      <h4>Forplejning</h4>
                      {(!selectedYouthIslandBooking.items || selectedYouthIslandBooking.items.length === 0) && (
                        <div className="request-products-state">No service lines attached to this booking.</div>
                      )}
                      {selectedYouthIslandBooking.items?.length > 0 && (
                        <p className="admin-calendar-servings">{buildYouthCalendarSchedule(selectedYouthIslandBooking)}</p>
                      )}
                    </div>

                    {selectedYouthIslandBooking.notes && (
                      <div className="admin-detail-section">
                        <h4>Notes</h4>
                        <p>{selectedYouthIslandBooking.notes}</p>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="profile-empty">Click an event to see the overview.</div>
                )}
              </article>
      </div>
    </section>
  );
}
