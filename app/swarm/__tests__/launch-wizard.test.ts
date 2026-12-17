// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LaunchWizard from "../_components/LaunchWizard";

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(LaunchWizard, { initialTemplate: null })));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const heading = () => host.querySelector("h2")?.textContent;
const submit = () => act(async () => host.querySelector<HTMLButtonElement>("button[type=submit]")!.click());

async function type(selector: string, value: string) {
  const el = host.querySelector<HTMLInputElement>(selector)!;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setValue.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("walks all five steps, blocking on invalid input", async () => {
  expect(heading()).toBe("Pick a template");
  await submit();
  expect(host.querySelector("[role=alert]")?.textContent).toContain("Fix 1 field");
  expect(heading()).toBe("Pick a template");

  await act(async () => host.querySelector<HTMLInputElement>("input[value=share]")!.click());
  await submit();
  expect(heading()).toBe("Describe the task");
  // Pre-filled from the Share template.
  expect(host.querySelector<HTMLInputElement>("#field-title")!.value).toBe("Share our launch on X");

  // Sponsor name is the one empty field.
  await submit();
  expect(heading()).toBe("Describe the task");
  expect(host.querySelector("#field-sponsorName")!.getAttribute("aria-invalid")).toBe("true");
  await type("#field-sponsorName", "Acme Labs");
  await submit();
  expect(heading()).toBe("Set the reward");
  expect(host.textContent).toContain("220,000");

  await type("#field-maxResults", "0");
  await submit();
  expect(heading()).toBe("Set the reward");
  await type("#field-maxResults", "50");
  expect(host.textContent).toContain("55,000");
  await submit();
  expect(heading()).toBe("Preview the campaign page");
  expect(host.textContent).toContain("Sponsored by Acme Labs");

  await submit();
  expect(heading()).toBe("Choose how to pay");
  expect(host.querySelector<HTMLInputElement>("input[value=card]")!.disabled).toBe(true);
  expect(host.querySelector<HTMLInputElement>("input[value=sbtc]")!.checked).toBe(true);
  expect(host.textContent).toMatch(/SWRM:sw_[a-z0-9]{6}/);
  await submit();
  expect(host.querySelector("[role=status]")?.textContent).toContain("no campaign was created");
});
