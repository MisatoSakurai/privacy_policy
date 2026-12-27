#!/usr/bin/env node

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appsDir = path.join(root, "apps");

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function text(value, lang) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  return value[lang] ?? value.ja ?? value.en ?? "";
}

function formatDate(iso, lang) {
  const [year, month, day] = String(iso).split("-").map(Number);
  if (!year || !month || !day) return escapeHtml(iso);
  if (lang === "en") {
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    });
  }
  return `${year}年${month}月${day}日`;
}

function required(record, field, label = record.slug ?? "unknown") {
  if (record[field] == null || record[field] === "") {
    throw new Error(`${label}: missing "${field}"`);
  }
}

function validatePolicy(policy) {
  required(policy, "slug");
  required(policy, "appName");
  required(policy, "developerName");
  required(policy, "contactEmail");
  required(policy, "effectiveDate");
  required(policy, "lastUpdated");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(policy.slug)) {
    throw new Error(`${policy.slug}: slug must be lowercase kebab-case`);
  }
}

function validateSupport(support, folderName) {
  if (support.slug && support.slug !== folderName) {
    throw new Error(`${folderName}: support.json slug must match the folder name`);
  }
}

function pageShell({
  lang,
  title,
  description,
  cssHref,
  jsHref,
  homeHref,
  body,
  brand = "Apps",
  footerJa = "このサイトは App Store 提出用のプライバシーポリシーとサポートページです。",
  footerEn = "This site provides privacy policies and support pages for App Store submission.",
}) {
  return `<!DOCTYPE html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="robots" content="index,follow" />
    <link rel="stylesheet" href="${cssHref}" />
    <noscript>
      <style>
        [data-lang-block][hidden] { display: block !important; }
      </style>
    </noscript>
  </head>
  <body>
    <a class="skip-link" href="#content">本文へ移動 / Skip to content</a>
    <header class="site-header">
      <a class="brand" href="${homeHref}">${escapeHtml(brand)}</a>
      <div class="header-actions">
        <div class="lang-switch" role="group" aria-label="Language">
          <button type="button" data-lang-switch="ja" aria-pressed="true">日本語</button>
          <button type="button" data-lang-switch="en" aria-pressed="false">English</button>
        </div>
      </div>
    </header>
    ${body}
    <footer class="site-footer wrap">
      <p data-lang-block="ja">${escapeHtml(footerJa)}</p>
      <p data-lang-block="en" hidden>${escapeHtml(footerEn)}</p>
    </footer>
    <script src="${jsHref}"></script>
  </body>
</html>
`;
}

function renderDataTable(items, lang) {
  if (!items?.length) {
    return lang === "en"
      ? "<p>This app does not collect personal data items beyond what is described on this page.</p>"
      : "<p>本ページに記載した内容を除き、個人情報に当たるデータ項目は取得しません。</p>";
  }

  const labels =
    lang === "en"
      ? { name: "Data", how: "How it is collected", purpose: "Purpose", storage: "Storage" }
      : { name: "データ", how: "取得方法", purpose: "利用目的", storage: "保存場所" };

  const rows = items
    .map((item) => {
      const storage =
        item.storedOnServer === true
          ? lang === "en"
            ? "Developer server"
            : "開発者のサーバー"
          : lang === "en"
            ? "On device"
            : "端末内";
      return `<tr>
        <td data-label="${labels.name}">${escapeHtml(text(item.name, lang))}</td>
        <td data-label="${labels.how}">${escapeHtml(text(item.how, lang))}</td>
        <td data-label="${labels.purpose}">${escapeHtml(text(item.purpose, lang))}</td>
        <td data-label="${labels.storage}">${escapeHtml(storage)}</td>
      </tr>`;
    })
    .join("\n");

  return `<table>
    <thead>
      <tr>
        <th>${labels.name}</th>
        <th>${labels.how}</th>
        <th>${labels.purpose}</th>
        <th>${labels.storage}</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>`;
}

function renderPermissions(items, lang) {
  if (!items?.length) {
    return lang === "en"
      ? "<p>This app does not request optional device permissions such as camera, photos, or location.</p>"
      : "<p>本アプリは、カメラ、写真、位置情報などの任意の端末権限を要求しません。</p>";
  }

  const separator = lang === "en" ? ": " : "：";
  return `<ul>${items
    .map(
      (item) =>
        `<li><strong>${escapeHtml(text(item.name, lang))}</strong>${separator}${escapeHtml(text(item.purpose, lang))}</li>`
    )
    .join("")}</ul>`;
}

function renderThirdParties(items, lang) {
  if (!items?.length) {
    return lang === "en"
      ? "<p>This app does not share user data with third-party analytics, advertising, or SDK providers.</p>"
      : "<p>本アプリは、解析、広告、その他の第三者SDK事業者へ利用者データを提供しません。</p>";
  }

  return `<ul>${items
    .map((item) => {
      const link = item.privacyUrl
        ? ` <a href="${escapeHtml(item.privacyUrl)}" rel="noopener noreferrer">${
            lang === "en" ? "Privacy policy" : "プライバシーポリシー"
          }</a>`
        : "";
      const separator = lang === "en" ? ": " : "：";
      return `<li><strong>${escapeHtml(item.name)}</strong>${separator}${escapeHtml(text(item.purpose, lang))}${link}</li>`;
    })
    .join("")}</ul>`;
}

function renderBlocks(blocks, lang) {
  return (blocks ?? [])
    .map((block) => {
      if (block.type === "ul") {
        const items = (block.items ?? [])
          .map((item) => `<li>${escapeHtml(text(item, lang) || item)}</li>`)
          .join("");
        return `<ul>${items}</ul>`;
      }

      if (block.type === "contact") {
        return `<div class="contact-box">
      <strong>${escapeHtml(text(block.name, lang))}</strong><br />
      <a href="mailto:${escapeHtml(block.email)}">${escapeHtml(block.email)}</a>
    </div>`;
      }

      if (block.type === "link") {
        return `<p><a href="${escapeHtml(block.href)}">${escapeHtml(text(block.text, lang) || block.text || block.href)}</a></p>`;
      }

      return `<p>${escapeHtml(text(block.text, lang) || block.text || "")}</p>`;
    })
    .join("\n    ");
}

function renderPageNav(policy, lang, current) {
  const privacyLabel = lang === "en" ? "Privacy Policy" : "プライバシーポリシー";
  const supportLabel = lang === "en" ? "Support" : "サポート";
  const privacyHref = current === "privacy" ? "./" : "../";
  const supportHref = current === "support" ? "./" : "./support/";

  return `<nav class="page-nav" aria-label="${lang === "en" ? "App pages" : "アプリのページ"}">
      <a href="${privacyHref}"${current === "privacy" ? ' aria-current="page"' : ""}>${privacyLabel}</a>
      <a href="${supportHref}"${current === "support" ? ' aria-current="page"' : ""}>${supportLabel}</a>
    </nav>`;
}

function renderCustomDocumentBody(record, lang, { title, updatedLabel, current, policy }) {
  const appName = text(record.appName ?? policy.appName, lang);
  const sections = record.sections?.[lang] ?? record.sections?.ja ?? [];
  const intro = record.intro?.[lang] ?? record.intro?.ja ?? [];
  const tocLabel = lang === "en" ? "Contents" : "目次";
  const updated = record.lastUpdated ?? policy.lastUpdated;

  return `<article class="paper wrap" data-lang-block="${lang}"${lang === "en" ? " hidden" : ""}>
    ${renderPageNav(policy, lang, current)}
    <h1>${escapeHtml(title)}</h1>
    <p class="app-name">${escapeHtml(appName)}</p>
    ${intro.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n    ")}
    <nav class="toc" aria-label="${escapeHtml(tocLabel)}">
      <strong>${escapeHtml(tocLabel)}</strong>
      <ul>
        ${sections
          .map(
            (section) =>
              `<li><a href="#${escapeHtml(section.id)}-${lang}">${escapeHtml(section.title)}</a></li>`
          )
          .join("")}
      </ul>
    </nav>
    ${sections
      .map(
        (section) => `<h2 id="${escapeHtml(section.id)}-${lang}">${escapeHtml(section.title)}</h2>
    ${renderBlocks(section.blocks, lang)}`
      )
      .join("\n\n    ")}
    <p class="updated">${escapeHtml(updatedLabel)}: ${escapeHtml(formatDate(updated, lang))}</p>
  </article>`;
}

function renderCustomPolicyBody(policy, lang) {
  return renderCustomDocumentBody(policy, lang, {
    title: lang === "en" ? "Privacy Policy" : "プライバシーポリシー",
    updatedLabel: lang === "en" ? "Effective date / Last updated" : "制定日・最終更新",
    current: "privacy",
    policy,
  });
}

function renderPolicyBody(policy, lang) {
  if (policy.sections) {
    return renderCustomPolicyBody(policy, lang);
  }

  const appName = text(policy.appName, lang);
  const developer = text(policy.developerName, lang);
  const collects = policy.collectsPersonalData
    ? lang === "en"
      ? "This app collects the data listed below."
      : "本アプリは、以下に記載するデータを取得します。"
    : lang === "en"
      ? "This app does not collect personal information on the developer's servers."
      : "本アプリは、開発者のサーバーで個人情報を収集しません。";

  const contactUrl = policy.contactUrl
    ? `<br /><a href="${escapeHtml(policy.contactUrl)}">${escapeHtml(policy.contactUrl)}</a>`
    : "";

  const copy =
    lang === "en"
      ? {
          eyebrow: "App Store Privacy Policy",
          title: `${appName} Privacy Policy`,
          effective: "Effective date",
          updated: "Last updated",
          toc: "Contents",
          intro: "1. Introduction",
          collect: "2. Data we collect and how we use it",
          permissions: "3. Device permissions",
          third: "4. Third parties",
          equal: "5. Equal protection by third parties",
          retain: "6. Retention and deletion",
          consent: "7. Withdrawing consent",
          account: "8. Accounts",
          tracking: "9. Tracking",
          children: "10. Children's privacy",
          transfer: "11. International transfers",
          security: "12. Security",
          changes: "13. Changes to this policy",
          contact: "14. Contact",
          introBody: `This privacy policy explains how ${developer} handles information in ${appName}.`,
          equalBody:
            "Any third party that receives user data from this app, including analytics tools, advertising networks, SDK providers, and related companies, is required to provide the same or equal protection of that data as stated in this policy and as required by the App Store Review Guidelines.",
          contactBody: "For questions about this policy or requests regarding your data, contact:",
        }
      : {
          eyebrow: "App Store プライバシーポリシー",
          title: `${appName} プライバシーポリシー`,
          effective: "施行日",
          updated: "最終更新日",
          toc: "目次",
          intro: "1. はじめに",
          collect: "2. 取得する情報と利用目的",
          permissions: "3. 端末の権限",
          third: "4. 第三者提供・委託",
          equal: "5. 第三者による同等の保護",
          retain: "6. 保存期間と削除",
          consent: "7. 同意の撤回",
          account: "8. アカウント",
          tracking: "9. トラッキング",
          children: "10. 子どものプライバシー",
          transfer: "11. 国外への移転",
          security: "12. 安全管理",
          changes: "13. ポリシーの変更",
          contact: "14. お問い合わせ",
          introBody: `本ポリシーは、${developer} が ${appName} において情報をどのように取り扱うかを説明するものです。`,
          equalBody:
            "本アプリから利用者データを受け取る第三者（解析ツール、広告ネットワーク、SDK事業者、関連会社を含みます）は、本ポリシーおよび App Store Reviewガイドラインが求める内容と同等以上の保護を当該データに提供します。",
          contactBody: "本ポリシーやデータに関するお問い合わせは、以下までご連絡ください。",
        };

  const tocItems = [
    ["intro", copy.intro],
    ["collect", copy.collect],
    ["permissions", copy.permissions],
    ["third", copy.third],
    ["equal", copy.equal],
    ["retain", copy.retain],
    ["consent", copy.consent],
    ["account", copy.account],
    ["tracking", copy.tracking],
    ["children", copy.children],
    ["transfer", copy.transfer],
    ["security", copy.security],
    ["changes", copy.changes],
    ["contact", copy.contact],
  ];

  return `<article class="paper wrap" data-lang-block="${lang}"${lang === "en" ? " hidden" : ""}>
    ${renderPageNav(policy, lang, "privacy")}
    <p class="eyebrow">${escapeHtml(copy.eyebrow)}</p>
    <h1>${escapeHtml(copy.title)}</h1>
    <p class="meta">
      <span>${escapeHtml(copy.effective)}: ${escapeHtml(formatDate(policy.effectiveDate, lang))}</span>
      <span>${escapeHtml(copy.updated)}: ${escapeHtml(formatDate(policy.lastUpdated, lang))}</span>
    </p>
    <p class="summary">${escapeHtml(text(policy.summary, lang))}</p>
    <nav class="toc" aria-label="${escapeHtml(copy.toc)}">
      <strong>${escapeHtml(copy.toc)}</strong>
      <ul>
        ${tocItems.map(([id, label]) => `<li><a href="#${id}-${lang}">${escapeHtml(label)}</a></li>`).join("")}
      </ul>
    </nav>

    <h2 id="intro-${lang}">${escapeHtml(copy.intro)}</h2>
    <p>${escapeHtml(copy.introBody)}</p>
    <p>${escapeHtml(collects)}</p>

    <h2 id="collect-${lang}">${escapeHtml(copy.collect)}</h2>
    ${renderDataTable(policy.dataItems, lang)}

    <h2 id="permissions-${lang}">${escapeHtml(copy.permissions)}</h2>
    ${renderPermissions(policy.devicePermissions, lang)}

    <h2 id="third-${lang}">${escapeHtml(copy.third)}</h2>
    ${renderThirdParties(policy.thirdParties, lang)}

    <h2 id="equal-${lang}">${escapeHtml(copy.equal)}</h2>
    <p>${escapeHtml(copy.equalBody)}</p>

    <h2 id="retain-${lang}">${escapeHtml(copy.retain)}</h2>
    <p>${escapeHtml(text(policy.retention, lang))}</p>
    <p>${escapeHtml(text(policy.deletion, lang))}</p>

    <h2 id="consent-${lang}">${escapeHtml(copy.consent)}</h2>
    <p>${escapeHtml(text(policy.consentWithdrawal, lang))}</p>

    <h2 id="account-${lang}">${escapeHtml(copy.account)}</h2>
    <p>${escapeHtml(text(policy.accountDeletion, lang))}</p>

    <h2 id="tracking-${lang}">${escapeHtml(copy.tracking)}</h2>
    <p>${escapeHtml(text(policy.trackingNote, lang))}</p>

    <h2 id="children-${lang}">${escapeHtml(copy.children)}</h2>
    <p>${escapeHtml(text(policy.children, lang))}</p>

    <h2 id="transfer-${lang}">${escapeHtml(copy.transfer)}</h2>
    <p>${escapeHtml(text(policy.internationalTransfer, lang))}</p>

    <h2 id="security-${lang}">${escapeHtml(copy.security)}</h2>
    <p>${escapeHtml(text(policy.security, lang))}</p>

    <h2 id="changes-${lang}">${escapeHtml(copy.changes)}</h2>
    <p>${escapeHtml(text(policy.changes, lang))}</p>

    <h2 id="contact-${lang}">${escapeHtml(copy.contact)}</h2>
    <p>${escapeHtml(copy.contactBody)}</p>
    <div class="contact-box">
      <strong>${escapeHtml(developer)}</strong><br />
      <a href="mailto:${escapeHtml(policy.contactEmail)}">${escapeHtml(policy.contactEmail)}</a>
      ${contactUrl}
    </div>
  </article>`;
}

function defaultSupport(policy) {
  const appJa = text(policy.appName, "ja");
  const appEn = text(policy.appName, "en");
  const developerJa = text(policy.developerName, "ja");
  const developerEn = text(policy.developerName, "en");

  return {
    slug: policy.slug,
    published: policy.published,
    appName: policy.appName,
    developerName: policy.developerName,
    contactEmail: policy.contactEmail,
    lastUpdated: policy.lastUpdated,
    summary: {
      ja: `${appJa} のサポートページ`,
      en: `Support page for ${appEn}`,
    },
    intro: {
      ja: [
        `${appJa} の使い方、不具合、ご意見、機能のご要望は、下記の連絡先までご連絡ください。`,
      ],
      en: [
        `For help using ${appEn}, bug reports, feedback, or feature requests, please use the contact details below.`,
      ],
    },
    sections: {
      ja: [
        {
          id: "contact",
          title: "1. お問い合わせ",
          blocks: [
            {
              type: "p",
              text: "アプリに関するご質問、不具合のご報告、ご意見は、次までご連絡ください。",
            },
            {
              type: "contact",
              name: { ja: developerJa, en: developerEn },
              email: policy.contactEmail,
            },
          ],
        },
        {
          id: "privacy",
          title: "2. プライバシーポリシー",
          blocks: [
            {
              type: "link",
              href: "../",
              text: { ja: `${appJa} のプライバシーポリシー`, en: `${appEn} Privacy Policy` },
            },
          ],
        },
      ],
      en: [
        {
          id: "contact",
          title: "1. Contact",
          blocks: [
            {
              type: "p",
              text: "For questions about the app, bug reports, or feedback, please contact:",
            },
            {
              type: "contact",
              name: { ja: developerJa, en: developerEn },
              email: policy.contactEmail,
            },
          ],
        },
        {
          id: "privacy",
          title: "2. Privacy Policy",
          blocks: [
            {
              type: "link",
              href: "../",
              text: { ja: `${appJa} のプライバシーポリシー`, en: `${appEn} Privacy Policy` },
            },
          ],
        },
      ],
    },
  };
}

function renderSupportBody(policy, support, lang) {
  const record = {
    ...support,
    appName: support.appName ?? policy.appName,
    lastUpdated: support.lastUpdated ?? policy.lastUpdated,
  };

  return renderCustomDocumentBody(record, lang, {
    title: lang === "en" ? "Support" : "サポート",
    updatedLabel: lang === "en" ? "Last updated" : "最終更新",
    current: "support",
    policy,
  });
}

function renderIndex(apps) {
  const published = apps.filter((app) => app.published);
  const cardsFor = (lang) =>
    published
      .map((app) => {
        const privacyLabel = lang === "en" ? "Privacy Policy" : "プライバシーポリシー";
        const supportLabel = lang === "en" ? "Support" : "サポート";
        return `<li class="app-card">
          <strong>${escapeHtml(text(app.appName, lang))}</strong>
          <span class="muted">${escapeHtml(app.slug)}</span>
          <div class="app-links">
            <a href="./apps/${escapeHtml(app.slug)}/">${privacyLabel}</a>
            <a href="./apps/${escapeHtml(app.slug)}/support/">${supportLabel}</a>
          </div>
        </li>`;
      })
      .join("\n");

  const body = `
    <main class="paper wrap" id="content">
      <div data-lang-block="ja">
        <p class="eyebrow">App Store</p>
        <h1>アプリのプライバシーポリシーとサポート</h1>
        <p class="lead">各アプリのプライバシーポリシーとサポートページです。App Store およびアプリ内から、該当するページをご覧ください。</p>
        <ul class="app-list">${cardsFor("ja") || "<li>公開中のページはまだありません。</li>"}</ul>
      </div>
      <div data-lang-block="en" hidden>
        <p class="eyebrow">App Store</p>
        <h1>App privacy policies and support</h1>
        <p class="lead">Privacy policies and support pages for each app. Open the matching page from the App Store listing or from within the app.</p>
        <ul class="app-list">${cardsFor("en") || "<li>No published pages yet.</li>"}</ul>
      </div>
    </main>`;

  return pageShell({
    lang: "ja",
    title: "プライバシーポリシーとサポート",
    description: "App Store 提出用プライバシーポリシーとサポートページの一覧",
    cssHref: "./css/styles.css",
    jsHref: "./js/policy.js",
    homeHref: "./",
    body,
  });
}

function renderAppPage(policy) {
  const title = policy.sections
    ? `プライバシーポリシー - ${text(policy.appName, "ja")}`
    : `${text(policy.appName, "ja")} プライバシーポリシー`;
  const body = `
    <main id="content">
      ${renderPolicyBody(policy, "ja")}
      ${renderPolicyBody(policy, "en")}
    </main>`;

  return pageShell({
    lang: "ja",
    title,
    description: text(policy.summary, "ja"),
    cssHref: "../../css/styles.css",
    jsHref: "../../js/policy.js",
    homeHref: "../../",
    body,
    footerJa: "このページは App Store 提出用のプライバシーポリシーです。",
    footerEn: "This page is a privacy policy for App Store submission.",
  });
}

function renderSupportPage(policy, support) {
  const appName = text(support.appName ?? policy.appName, "ja");
  const body = `
    <main id="content">
      ${renderSupportBody(policy, support, "ja")}
      ${renderSupportBody(policy, support, "en")}
    </main>`;

  return pageShell({
    lang: "ja",
    title: `サポート - ${appName}`,
    description: text(support.summary ?? policy.summary, "ja"),
    cssHref: "../../../css/styles.css",
    jsHref: "../../../js/policy.js",
    homeHref: "../../../",
    body,
    footerJa: "このページは App Store 提出用のサポートページです。",
    footerEn: "This page is a support page for App Store submission.",
  });
}

function renderUnpublishedPage({ cssHref, jsHref, homeHref }) {
  return pageShell({
    lang: "ja",
    title: "ページが見つかりません",
    description: "指定されたページは見つかりませんでした。",
    cssHref,
    jsHref,
    homeHref,
    body: `<main class="paper wrap" id="content">
      <div data-lang-block="ja">
        <h1>ページが見つかりません</h1>
        <p>指定されたページは見つかりませんでした。<a href="${homeHref}">一覧へ戻る</a></p>
      </div>
      <div data-lang-block="en" hidden>
        <h1>Page not found</h1>
        <p>The requested page could not be found. <a href="${homeHref}">Back to the list</a></p>
      </div>
    </main>`,
  }).replace(
    '<meta name="robots" content="index,follow" />',
    '<meta name="robots" content="noindex,nofollow" />'
  );
}

function renderNotFound() {
  return pageShell({
    lang: "ja",
    title: "ページが見つかりません",
    description: "指定されたページは見つかりませんでした。",
    cssHref: "./css/styles.css",
    jsHref: "./js/policy.js",
    homeHref: "./",
    body: `<main class="paper wrap" id="content">
      <div data-lang-block="ja">
        <h1>ページが見つかりません</h1>
        <p>指定されたページは見つかりませんでした。<a href="./">一覧へ戻る</a></p>
      </div>
      <div data-lang-block="en" hidden>
        <h1>Page not found</h1>
        <p>The requested page could not be found. <a href="./">Back to the list</a></p>
      </div>
    </main>`,
  });
}

async function readJsonIfExists(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function loadApps() {
  const entries = await readdir(appsDir, { withFileTypes: true });
  const apps = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(appsDir, entry.name);
    const policy = JSON.parse(await readFile(path.join(dir, "policy.json"), "utf8"));
    validatePolicy(policy);
    if (policy.slug !== entry.name) {
      throw new Error(`${entry.name}: slug must match the folder name`);
    }

    const customSupport = await readJsonIfExists(path.join(dir, "support.json"));
    if (customSupport) {
      validateSupport(customSupport, entry.name);
    }

    apps.push({
      ...policy,
      support: customSupport ?? defaultSupport(policy),
      supportPublished:
        policy.published && (customSupport?.published ?? true),
    });
  }

  return apps.sort((a, b) => a.slug.localeCompare(b.slug));
}

async function main() {
  const apps = await loadApps();

  await writeFile(path.join(root, "index.html"), renderIndex(apps));
  await writeFile(path.join(root, "404.html"), renderNotFound());

  for (const app of apps) {
    const dir = path.join(appsDir, app.slug);
    const supportDir = path.join(dir, "support");
    await mkdir(supportDir, { recursive: true });

    await writeFile(
      path.join(dir, "index.html"),
      app.published
        ? renderAppPage(app)
        : renderUnpublishedPage({
            cssHref: "../../css/styles.css",
            jsHref: "../../js/policy.js",
            homeHref: "../../",
          })
    );

    await writeFile(
      path.join(supportDir, "index.html"),
      app.supportPublished
        ? renderSupportPage(app, app.support)
        : renderUnpublishedPage({
            cssHref: "../../../css/styles.css",
            jsHref: "../../../js/policy.js",
            homeHref: "../../../",
          })
    );
  }

  const publishedCount = apps.filter((app) => app.published).length;
  const supportCount = apps.filter((app) => app.supportPublished).length;
  console.log(
    `Generated ${publishedCount} published privacy page(s) and ${supportCount} support page(s).`
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
