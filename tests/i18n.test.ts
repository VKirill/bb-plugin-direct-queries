import { describe, it, expect, beforeEach } from "vitest";
import { en, ru, detectLocale } from "../i18n.ts";

describe("i18n", () => {
  beforeEach(() => {
    document.documentElement.lang = "en";
    document.documentElement.removeAttribute("data-pk-lang");
    document.body.innerHTML = "";
  });

  it("en and ru have identical key sets", () => {
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
  });

  it("all en and ru values are non-empty strings", () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), `en.${key}`).not.toBe("");
    }
    for (const [key, value] of Object.entries(ru)) {
      expect(value.trim(), `ru.${key}`).not.toBe("");
    }
  });

  it("names the analytics tab in both locales", () => {
    expect(en.analyticsTab).toBe("Analytics");
    expect(ru.analyticsTab).toBe("Аналитика");
  });

  it("names the bids controls in both locales", () => {
    expect(en.bidsTitle).toBe("Search bids");
    expect(ru.bidsTitle).toBe("Ставки");
    expect(en.bidsEnable).toBe(
      "Adjust search bids along the traffic ladder every 6 hours",
    );
    expect(ru.bidsEnable).toBe(
      "Двигать ставки поиска по лестнице трафика каждые 6 часов",
    );
    expect(en.bidsApply).toBe("Change bids in Direct");
    expect(ru.bidsApply).toBe("Менять ставки в Директе");
    expect(en.bidsSkipCampaigns).toBe(
      "Skip campaigns (substring, one per line)",
    );
    expect(ru.bidsSkipCampaigns).toBe(
      "Не трогать кампании (подстрока, по одной в строке)",
    );
  });

  it("names the keyword growth controls in both locales", () => {
    expect(en.growthTitle).toBe("New keywords");
    expect(ru.growthTitle).toBe("Новые фразы");
    expect(en.growthEnable).toBe(
      "Turn kept queries with enough impressions into keywords at 06:20 MSK",
    );
    expect(ru.growthEnable).toBe(
      "Добавлять одобренные запросы с достаточным числом показов как фразы в 06:20 МСК",
    );
    expect(en.growthApply).toBe("Add keywords in Direct");
    expect(ru.growthApply).toBe("Добавлять фразы в Директ");
  });

  it("detects ru from document lang", () => {
    document.documentElement.lang = "ru";
    expect(detectLocale()).toBe("ru");
    document.documentElement.lang = "ru-RU";
    expect(detectLocale()).toBe("ru");
  });

  it("detects ru from data-pk-lang with lang=en", () => {
    document.documentElement.setAttribute("data-pk-lang", "ru");
    expect(detectLocale()).toBe("ru");
  });

  it("detects ru from a Cyrillic sidebar aria-label with lang=en", () => {
    document.body.innerHTML =
      '<div data-sidebar="sidebar"><button aria-label="Проекты"></button></div>';
    expect(detectLocale()).toBe("ru");
  });

  it("defaults to en", () => {
    document.body.innerHTML =
      '<div data-sidebar="sidebar"><button aria-label="Projects"></button></div>';
    expect(detectLocale()).toBe("en");
  });
});
