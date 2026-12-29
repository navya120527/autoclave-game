/**
 * Unified pointer (mouse/touch/pen) and keyboard input controller.
 * Translates CSS client coordinates into logical canvas coordinates using the
 * renderer's active viewport transform.
 */
(function (root) {
  "use strict";

  const ManuscriptGame = (root.ManuscriptGame = root.ManuscriptGame || {});

  class InputController {
    constructor(canvas, getTransform, callbacks) {
      this.canvas = canvas;
      this.getTransform = getTransform;
      this.callbacks = callbacks || {};

      this.pointer = { x: -1, y: -1, active: false };

      this._onPointerMove = this._handlePointerMove.bind(this);
      this._onPointerDown = this._handlePointerDown.bind(this);
      this._onPointerLeave = this._handlePointerLeave.bind(this);
      this._onKeyDown = this._handleKeyDown.bind(this);

      this.attach();
    }

    attach() {
      this.canvas.addEventListener("pointermove", this._onPointerMove);
      this.canvas.addEventListener("pointerdown", this._onPointerDown);
      this.canvas.addEventListener("pointerleave", this._onPointerLeave);
      window.addEventListener("keydown", this._onKeyDown);
    }

    destroy() {
      this.canvas.removeEventListener("pointermove", this._onPointerMove);
      this.canvas.removeEventListener("pointerdown", this._onPointerDown);
      this.canvas.removeEventListener("pointerleave", this._onPointerLeave);
      window.removeEventListener("keydown", this._onKeyDown);
    }

    clientToVirtual(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const tx = this.getTransform();
      const cssX = clientX - rect.left;
      const cssY = clientY - rect.top;
      return {
        x: (cssX - tx.offsetX) / tx.scale,
        y: (cssY - tx.offsetY) / tx.scale,
      };
    }

    _handlePointerMove(event) {
      const pt = this.clientToVirtual(event.clientX, event.clientY);
      this.pointer.x = pt.x;
      this.pointer.y = pt.y;
      this.pointer.active = true;
      if (this.callbacks.onPointerMove) {
        this.callbacks.onPointerMove(pt);
      }
    }

    _handlePointerDown(event) {
      if (event.button !== undefined && event.button !== 0) return;
      const pt = this.clientToVirtual(event.clientX, event.clientY);
      this.pointer.x = pt.x;
      this.pointer.y = pt.y;
      this.pointer.active = true;
      if (this.callbacks.onPointerDown) {
        this.callbacks.onPointerDown(pt);
      }
    }

    _handlePointerLeave() {
      this.pointer.active = false;
      if (this.callbacks.onPointerLeave) {
        this.callbacks.onPointerLeave();
      }
    }

    _handleKeyDown(event) {
      // Avoid hijacking shortcuts while user presses keys inside native form fields
      const tag = event.target && event.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      const key = event.key.toLowerCase();
      if (this.callbacks.onKeyDown) {
        this.callbacks.onKeyDown(key, event);
      }
    }
  }

  ManuscriptGame.InputController = InputController;
})(window);
