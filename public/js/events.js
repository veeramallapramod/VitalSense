/**
 * VitalSense Care Console - Events Module
 * Handles Event History view rendering, filtering, and real-time updates.
 */

const EventsModule = (() => {
  let currentFilter = 'ALL';

  function init() {
    const filterButtons = document.querySelectorAll('.filter-btn');
    filterButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        filterButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.dataset.category || 'ALL';
        fetchAndRenderEvents();
      });
    });

    const clearBtn = document.getElementById('btnClearEvents');
    if (clearBtn) {
      clearBtn.addEventListener('click', async () => {
        if (!confirm('Are you sure you want to clear the session event log?')) return;
        try {
          const res = await fetch('/api/events/clear', { method: 'POST' });
          if (res.ok) {
            fetchAndRenderEvents();
          }
        } catch (err) {
          console.error('Failed to clear events:', err);
        }
      });
    }

    const exportBtn = document.getElementById('btnExportEvents');
    if (exportBtn) {
      exportBtn.addEventListener('click', async () => {
        try {
          const res = await fetch('/api/events?limit=500');
          const data = await res.json();
          const blob = new Blob([JSON.stringify(data.events, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `vitalsense-events-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
          a.click();
          URL.revokeObjectURL(url);
        } catch (err) {
          alert('Export failed: ' + err.message);
        }
      });
    }

    fetchAndRenderEvents();
  }

  async function fetchAndRenderEvents() {
    const tableBody = document.getElementById('eventsTableBody');
    const emptyState = document.getElementById('eventsEmptyState');
    const countBadge = document.getElementById('eventsTotalCount');

    if (!tableBody) return;

    try {
      const url = currentFilter === 'ALL' ? '/api/events' : `/api/events?category=${encodeURIComponent(currentFilter)}`;
      const res = await fetch(url);
      const data = await res.json();
      const events = data.events || [];

      if (countBadge) {
        countBadge.textContent = `${events.length} logged`;
      }

      if (events.length === 0) {
        tableBody.innerHTML = '';
        if (emptyState) emptyState.style.display = 'block';
        return;
      }

      if (emptyState) emptyState.style.display = 'none';

      tableBody.innerHTML = events.map(evt => {
        const timeObj = new Date(evt.timestamp);
        const timeStr = timeObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const dateStr = timeObj.toLocaleDateString();

        let tagClass = 'tag-system';
        if (evt.category === 'ALERTS') tagClass = 'tag-alerts';
        if (evt.category === 'READINGS') tagClass = 'tag-readings';

        let detailString = '';
        if (evt.details && Object.keys(evt.details).length > 0) {
          detailString = `<div style="font-size: 0.72rem; color: #94a3b8; margin-top: 0.25rem; font-family: monospace;">` +
            Object.entries(evt.details).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' | ') +
            `</div>`;
        }

        return `
          <tr>
            <td style="white-space: nowrap;">
              <span style="font-weight: 600; color: #f8fafc;">${timeStr}</span>
              <span style="display: block; font-size: 0.72rem; color: #64748b;">${dateStr}</span>
            </td>
            <td>
              <span class="event-tag ${tagClass}">${evt.category}</span>
            </td>
            <td>
              <div style="font-weight: 500;">${escapeHtml(evt.message)}</div>
              ${detailString}
            </td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      console.error('Failed to fetch events:', err);
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  return {
    init,
    refresh: fetchAndRenderEvents
  };
})();
