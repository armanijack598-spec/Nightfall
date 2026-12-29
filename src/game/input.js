// Unified input: keyboard + touch joystick/buttons
const ACTIVE_PERK_KEYS = { "1": "perk_dead_hard", "2": "perk_clairvoyance", "3": "perk_wiretap" };
export class Input {
  constructor() {
    this.joy = { x: 0, y: 0 };
    this.keys = new Set();
    this.held = { primary: false, secondary: false, ability: false, perk_dead_hard: false, perk_clairvoyance: false, perk_wiretap: false, mobility: false, run: false, drop: false };
    this.runToggled = false;
    this.autoHit = false;
    this.aimDirection = null;
    this.pressed = { primary: false, secondary: false, ability: false, perk_dead_hard: false, perk_clairvoyance: false, perk_wiretap: false, mobility: false, run: false, drop: false };
    this.attached = false;
    this._onKeyDown = (e) => this.handleKeyDown(e);
    this._onKeyUp = (e) => this.handleKeyUp(e);
    this._onBlur = () => this.reset();
  }

  attach() {
    if (this.attached || typeof window === "undefined") return;
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
    window.addEventListener("blur", this._onBlur);
    this.attached = true;
  }

  detach() {
    if (!this.attached || typeof window === "undefined") return;
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);
    window.removeEventListener("blur", this._onBlur);
    this.attached = false;
    this.reset();
  }

  reset() {
    this.keys.clear();
    this.joy.x = 0;
    this.joy.y = 0;
    this.held.primary = false;
    this.held.secondary = false;
    this.held.ability = false;
    for (const action of Object.values(ACTIVE_PERK_KEYS)) this.held[action] = false;
    this.held.mobility = false;
    this.held.run = false;
    this.held.drop = false;
    this.runToggled = false;
    this.aimDirection = null;
    this.pressed.primary = false;
    this.pressed.secondary = false;
    this.pressed.ability = false;
    for (const action of Object.values(ACTIVE_PERK_KEYS)) this.pressed[action] = false;
    this.pressed.mobility = false;
    this.pressed.run = false;
    this.pressed.drop = false;
  }

  handleKeyDown(e) {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "spacebar"].includes(k)) e.preventDefault();
    if (k === "w" || k === "arrowup" || k === "a" || k === "arrowleft" || k === "s" || k === "arrowdown" || k === "d" || k === "arrowright") {
      this.keys.add(k);
    }
    if (e.repeat) return;
    if (k === " " || k === "spacebar" || k === "j") this.press("primary");
    else if (k === "e" || k === "k") this.press("secondary");
    else if (k === "q" || k === "f") this.press("ability");
    else if (ACTIVE_PERK_KEYS[k]) this.press(ACTIVE_PERK_KEYS[k]);
    else if (k === "c") this.press("mobility");
    else if (k === "r") this.press("drop");
    else if (k === "shift") {
      this.held.run = true;
      this.pressed.run = true;
    }
  }

  handleKeyUp(e) {
    const k = e.key.toLowerCase();
    this.keys.delete(k);
    if (k === "shift") this.held.run = false;
    if (k === " " || k === "spacebar" || k === "j") this.release("primary");
    if (k === "e" || k === "k") this.release("secondary");
    if (k === "r") this.release("drop");
    if (k === "c") this.release("mobility");
    if (ACTIVE_PERK_KEYS[k]) this.release(ACTIVE_PERK_KEYS[k]);
    if (k === "q" || k === "f") this.release("ability");
  }

  press(name) {
    if (!(name in this.pressed)) return;
    this.pressed[name] = true;
    this.held[name] = true;
  }

  release(name) {
    if (!(name in this.held)) return;
    this.held[name] = false;
  }

  toggle(name) {
    if (name === "run") {
      this.runToggled = !this.runToggled;
      return this.runToggled;
    }
    if (name === "autoHit") {
      this.autoHit = !this.autoHit;
      return this.autoHit;
    }
    return false;
  }

  isHeld(name) {
    return name === "run" ? !!(this.held.run || this.runToggled) : !!this.held[name];
  }

  consumePressed(name) {
    if (this.pressed[name]) {
      this.pressed[name] = false;
      return true;
    }
    return false;
  }

  endFrame() {
    this.pressed.primary = false;
    this.pressed.secondary = false;
    this.pressed.ability = false;
    for (const action of Object.values(ACTIVE_PERK_KEYS)) this.pressed[action] = false;
    this.pressed.mobility = false;
    this.pressed.run = false;
    this.pressed.drop = false;
  }

  setAimDirection(x, y) {
    const length = Math.hypot(x, y);
    if (length > 8) this.aimDirection = { x: x / length, y: y / length };
  }

  clearAimDirection() { this.aimDirection = null; }

  setJoystick(x, y) {
    this.joy.x = x;
    this.joy.y = y;
  }

  getMove() {
    let x = this.joy.x || 0;
    let y = this.joy.y || 0;
    const k = this.keys;
    let kx = 0;
    let ky = 0;
    if (k.has("a") || k.has("arrowleft")) kx -= 1;
    if (k.has("d") || k.has("arrowright")) kx += 1;
    if (k.has("w") || k.has("arrowup")) ky -= 1;
    if (k.has("s") || k.has("arrowdown")) ky += 1;
    if (kx !== 0 || ky !== 0) {
      const kl = Math.hypot(kx, ky) || 1;
      x = kx / kl;
      y = ky / kl;
    }
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    // Fixed top-down 2D movement: up is negative Y, right is positive X.
    return { x, y };
  }
}