import type { WorldSnapshot } from '../sim/types';

export class LeaderboardView {
  readonly el: HTMLElement;
  private bodyEl: HTMLElement;

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'leaderboard-overlay';
    this.el.style.display = 'none';
    this.el.innerHTML = `
      <div class="leaderboard-card">
        <h2>Leaderboard</h2>
        <table class="leaderboard-table">
          <thead>
            <tr>
              <th>Nickname</th>
              <th>Role</th>
              <th>Frags</th>
              <th>Deaths</th>
              <th>Cash</th>
              <th>Wanted</th>
            </tr>
          </thead>
          <tbody id="lb-body"></tbody>
        </table>
      </div>
    `;
    container.appendChild(this.el);
    this.bodyEl = this.el.querySelector('#lb-body')!;
  }

  setVisible(visible: boolean): void {
    this.el.style.display = visible ? 'flex' : 'none';
  }

  update(snapshot: WorldSnapshot, localPlayerId: string, hostId: string | null): void {
    if (this.el.style.display === 'none') return;
    const rows = [...snapshot.players].sort(
      (a, b) => b.frags - a.frags || b.cash - a.cash || a.name.localeCompare(b.name),
    );
    this.bodyEl.innerHTML = '';
    for (const p of rows) {
      const tr = document.createElement('tr');
      if (p.id === localPlayerId) tr.className = 'lb-self';
      const cells = [
        p.name,
        p.id === hostId ? 'Host' : 'Peer',
        String(p.frags),
        String(p.deaths),
        `$${p.cash}`,
        p.wantedStars > 0 ? '★'.repeat(p.wantedStars) : '—',
      ];
      for (const text of cells) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
      }
      this.bodyEl.appendChild(tr);
    }
  }

  dispose(): void {
    this.el.remove();
  }
}
