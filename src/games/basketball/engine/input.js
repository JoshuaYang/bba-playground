const PREVENT_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

export class InputManager {
  constructor() {
    this.down = new Set();
    this.prevDown = new Set();
    this.lastTapTime = new Map();
    this.doubleTapped = new Set();

    this.onKeyDown = (e) => {
      if (PREVENT_KEYS.has(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat && !this.down.has(e.code)) {
        const now = performance.now();
        const prev = this.lastTapTime.get(e.code) || 0;
        if (now - prev < 240) {
          this.doubleTapped.add(e.code);
          this.lastTapTime.set(e.code, 0);
        } else {
          this.lastTapTime.set(e.code, now);
        }
      }
      this.down.add(e.code);
    };

    this.onKeyUp = (e) => {
      this.down.delete(e.code);
    };

    this.onBlur = () => {
      this.down.clear();
      this.prevDown.clear();
      this.doubleTapped.clear();
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  destroy() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.down.clear();
    this.prevDown.clear();
    this.doubleTapped.clear();
  }

  wasDoubleTapped(codes) {
    for (const c of codes) {
      if (this.doubleTapped.has(c)) return true;
    }
    return false;
  }

  isDown(codes) {
    for (const c of codes) {
      if (this.down.has(c)) return true;
    }
    return false;
  }

  wasPressed(codes) {
    for (const c of codes) {
      if (this.down.has(c) && !this.prevDown.has(c)) return true;
    }
    return false;
  }

  wasReleased(codes) {
    for (const c of codes) {
      if (!this.down.has(c) && this.prevDown.has(c)) return true;
    }
    return false;
  }

  getPlayerInput(slot, isTwoPlayer) {
    if (slot === 0) {
      const left = isTwoPlayer ? ['KeyA'] : ['KeyA', 'ArrowLeft'];
      const right = isTwoPlayer ? ['KeyD'] : ['KeyD', 'ArrowRight'];
      const jump = isTwoPlayer ? ['KeyW'] : ['KeyW', 'ArrowUp'];
      const action = isTwoPlayer ? ['KeyJ', 'Space'] : ['KeyJ', 'Space', 'KeyZ'];
      const special = isTwoPlayer ? ['KeyK'] : ['KeyK', 'KeyX'];
      const dash = isTwoPlayer ? ['KeyL', 'ShiftLeft'] : ['KeyL', 'ShiftLeft', 'KeyC'];
      const item = isTwoPlayer ? ['KeyE', 'KeyU', 'KeyQ'] : ['KeyE', 'KeyU', 'KeyQ'];

      return {
        left: this.isDown(left),
        right: this.isDown(right),
        jumpPressed: this.wasPressed(jump),
        jumpDown: this.isDown(jump),
        actionDown: this.isDown(action),
        actionPressed: this.wasPressed(action),
        actionReleased: this.wasReleased(action),
        specialPressed: this.wasPressed(special),
        itemPressed: this.wasPressed(item),
        dashPressed:
          this.wasPressed(dash) || this.wasDoubleTapped(left) || this.wasDoubleTapped(right),
      };
    } else {
      const left = ['ArrowLeft'];
      const right = ['ArrowRight'];
      const jump = ['ArrowUp'];
      const action = ['Numpad1', 'KeyN', 'Enter'];
      const special = ['Numpad2', 'KeyM', 'BracketLeft'];
      const dash = ['Numpad3', 'Comma', 'ShiftRight'];
      const item = ['Numpad0', 'KeyP', 'Slash'];

      return {
        left: this.isDown(left),
        right: this.isDown(right),
        jumpPressed: this.wasPressed(jump),
        jumpDown: this.isDown(jump),
        actionDown: this.isDown(action),
        actionPressed: this.wasPressed(action),
        actionReleased: this.wasReleased(action),
        specialPressed: this.wasPressed(special),
        itemPressed: this.wasPressed(item),
        dashPressed:
          this.wasPressed(dash) || this.wasDoubleTapped(left) || this.wasDoubleTapped(right),
      };
    }
  }

  endFrame() {
    this.prevDown = new Set(this.down);
    this.doubleTapped.clear();
  }
}
