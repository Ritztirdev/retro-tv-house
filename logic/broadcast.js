// 各局の編成を繰り返す。離席中はタイマーや動画プレーヤーを動かさない。
export class Broadcast {
  constructor(programs, now = Date.now()) {
    this.programs = programs;
    this.startedAt = now;
    this.cycleSeconds = programs.reduce((total, program) => total + program.seconds, 0);
  }

  current(now = Date.now()) {
    let offset = Math.max(0, now - this.startedAt) / 1000 % this.cycleSeconds;
    for (const program of this.programs) {
      if (offset < program.seconds) return { program, offset };
      offset -= program.seconds;
    }
    return { program: this.programs[0], offset: 0 };
  }

  align(program, position, now = Date.now()) {
    const index = this.programs.indexOf(program);
    if (index < 0) return;
    const preceding = this.programs.slice(0, index).reduce((sum, p) => sum + p.seconds, 0);
    this.startedAt = now - (preceding + Math.max(0, Math.min(position, program.seconds))) * 1000;
  }

  // 番組の長さが後から分かったときに、1周の長さを計算し直す。
  refresh() {
    this.cycleSeconds = this.programs.reduce((total, program) => total + program.seconds, 0);
  }

  advance(program) {
    const next = (this.programs.indexOf(program) + 1) % this.programs.length;
    this.align(this.programs[next], 0);
  }

  // 前の番組の頭へ戻す（最初の番組なら最後の番組へ）。
  back(program) {
    const count = this.programs.length, previous = (this.programs.indexOf(program) - 1 + count) % count;
    this.align(this.programs[previous], 0);
  }
}
