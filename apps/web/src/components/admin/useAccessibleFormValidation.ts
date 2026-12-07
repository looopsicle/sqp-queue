"use client";

import { useEffect } from "react";

/**
 * Implements Modern Web Guidance `validate-input-after-interaction` and
 * `accessible-error-announcement`:
 * - Initializes `aria-invalid="false"` on all controls inside `formRef`
 * - Syncs `aria-invalid` and `data-error` ID in `aria-describedby` on blur/change/input/invalid
 * - Announces newly revealed errors via a single polite `aria-live` region (500ms delay)
 */
export function useAccessibleFormValidation(
  formRef: React.RefObject<HTMLFormElement | null>,
  activeKey?: unknown
) {
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;

    const announcer = document.createElement("div");
    announcer.setAttribute("aria-live", "polite");
    announcer.className = "visually-hidden";
    document.body.append(announcer);

    let announceTimer: number | undefined;
    let announcedField: Element | null = null;
    const flagged = new WeakSet<Element>();
    const announced = new WeakSet<Element>();

    const supportsUserInvalid =
      typeof CSS !== "undefined" && CSS.supports?.("selector(:user-invalid)");

    const linkError = (el: HTMLElement, shown: boolean) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length > 0) {
        el.setAttribute("aria-describedby", ids.join(" "));
      } else {
        el.removeAttribute("aria-describedby");
      }
    };

    const announceError = (el: HTMLElement) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const errorNode = document.getElementById(errorId);
      if (!errorNode) return;
      const labelEl = form.querySelector(`label[for="${el.id}"]`);
      const labelText = labelEl?.textContent?.trim();
      const prefix = labelText ? `${labelText}: ` : "";
      window.clearTimeout(announceTimer);
      announcer.textContent = "";
      announcedField = el;
      announceTimer = window.setTimeout(() => {
        announcer.textContent = prefix + (errorNode.textContent?.trim() ?? "");
      }, 500);
    };

    const syncAria = (target: EventTarget | null, announce = false) => {
      if (!(target instanceof HTMLElement)) return;
      if (!target.matches("input, select, textarea")) return;

      const control = target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
      const isInvalid = supportsUserInvalid
        ? control.matches(":user-invalid")
        : flagged.has(control) && !control.validity.valid;

      if (!supportsUserInvalid && flagged.has(control)) {
        control.classList.toggle("user-invalid-fallback", !control.validity.valid);
        control.classList.toggle("user-valid-fallback", control.validity.valid);
      }

      if (isInvalid) {
        if (announce && !announced.has(control)) {
          announceError(control);
          announced.add(control);
        }
        control.setAttribute("aria-invalid", "true");
        linkError(control, true);
        flagged.add(control);
      } else if (flagged.has(control) || control.getAttribute("aria-invalid") !== "true") {
        control.setAttribute("aria-invalid", "false");
        linkError(control, false);
        flagged.delete(control);
        announced.delete(control);
        if (announcedField === control) {
          window.clearTimeout(announceTimer);
          announcer.textContent = "";
        }
      }
    };

    form.querySelectorAll("input, select, textarea").forEach((el) => {
      if (!el.hasAttribute("aria-invalid")) {
        el.setAttribute("aria-invalid", "false");
      }
      el.classList.remove("user-invalid-fallback", "user-valid-fallback");
    });

    const onBlur = (e: Event) => {
      if (e.target instanceof HTMLElement && e.target.matches("input, select, textarea")) {
        flagged.add(e.target);
      }
      syncAria(e.target, true);
    };
    const onInput = (e: Event) => {
      if (e.target instanceof HTMLElement && e.target.hasAttribute("aria-invalid")) {
        syncAria(e.target, false);
      }
    };
    const onChange = (e: Event) => {
      if (e.target instanceof HTMLElement && e.target.matches("input, select, textarea")) {
        flagged.add(e.target);
      }
      syncAria(e.target, true);
    };
    const onInvalid = (e: Event) => {
      if (e.target instanceof HTMLElement) {
        flagged.add(e.target);
        announced.add(e.target);
      }
      syncAria(e.target, false);
    };
    const onReset = () => {
      window.setTimeout(() => {
        form.querySelectorAll("input, select, textarea").forEach((el) => {
          flagged.delete(el);
          announced.delete(el);
          el.classList.remove("user-invalid-fallback", "user-valid-fallback");
          el.setAttribute("aria-invalid", "false");
          if (el instanceof HTMLElement) linkError(el, false);
        });
      });
    };

    form.addEventListener("blur", onBlur, true);
    form.addEventListener("input", onInput);
    form.addEventListener("change", onChange, true);
    form.addEventListener("invalid", onInvalid, true);
    form.addEventListener("reset", onReset, true);

    return () => {
      window.clearTimeout(announceTimer);
      form.removeEventListener("blur", onBlur, true);
      form.removeEventListener("input", onInput);
      form.removeEventListener("change", onChange, true);
      form.removeEventListener("invalid", onInvalid, true);
      form.removeEventListener("reset", onReset, true);
      announcer.remove();
    };
  }, [formRef, activeKey]);
}
