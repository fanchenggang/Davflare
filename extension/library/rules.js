"use strict";

const { loadTabRules, persistTabRules, renderTabRules, applyGroupsToCurrentWindow, openRuleDialog, submitRule } = (() => {
  /* ---------- tab group rules ---------- */

  async function loadTabRules() {
    $("bannerRules").classList.add("hidden");
    var made = await makeClient();
    if (!made.cfg.instanceUrl) {
      showRulesBanner(t.needConfig, t.openSettings, openSettings);
      renderTabRules();
      return;
    }
    var res = await made.client.getFile(RULES_FILE);
    if (!res.ok) {
      showRulesBanner(errorText(res.kind), t.openSettings, openSettings);
      renderTabRules();
      return;
    }
    appState.rulesScope = LibraryTools.scope(made.cfg);
    appState.rulesEtag = res.etag;
    var parsed = null;
    if (res.text) {
      try {
        parsed = JSON.parse(res.text);
      } catch (err) {
        parsed = null;
      }
    }
    appState.tabRules = TabRules.normalize(parsed);
    renderTabRules();
  }

  async function persistTabRules() {
    var made = await makeClient();
    if (!made.cfg.instanceUrl) {
      showRulesBanner(t.needConfig, t.openSettings, openSettings);
      return false;
    }
    if (appState.rulesScope !== LibraryTools.scope(made.cfg)) {
      showRulesBanner(t.errConflict);
      return false;
    }
    var put = await made.client.putFile(
      RULES_FILE,
      JSON.stringify(appState.tabRules, null, 2),
      "application/json; charset=utf-8",
      appState.rulesEtag
    );
    if (put.ok) {
      appState.rulesEtag = put.etag;
      return true;
    }
    if (put.kind === "conflict") {
      showRulesBanner(t.errConflict);
      await loadTabRules();
      return false;
    }
    showRulesBanner(errorText(put.kind), t.openSettings, openSettings);
    return false;
  }

  function renderTabRules() {
    $("fallbackDomain").checked = Boolean(appState.tabRules.fallbackDomain);

    var container = $("ruleList");
    container.textContent = "";
    var rules = appState.tabRules.rules;

    var empty = $("rulesEmpty");
    if (!rules.length) {
      renderEmptyState(empty, {
        title: t.emptyRulesTitle,
        desc: t.rulesEmpty,
        actions: [
          { label: t.groupCurrentWindow, kind: "primary", onClick: applyGroupsToCurrentWindow },
        ],
      });
      return;
    }
    empty.classList.add("hidden");

    for (var i = 0; i < rules.length; i++) {
      (function (rule) {
        container.appendChild(ruleRow(rule));
      })(rules[i]);
    }
  }

  function ruleSummary(rule) {
    var labels =
      lang === "zh"
        ? { domain: "域: ", url: "url~ ", title: "标题~ ", regex: "re: " }
        : { domain: t.ruleDomainLabel + ": ", url: "URL~ ", title: t.titleLabel + "~ ", regex: "re: " };
    var parts = [];
    if (rule.domain) parts.push(labels.domain + rule.domain);
    if (rule.urlIncludes) parts.push(labels.url + rule.urlIncludes);
    if (rule.titleIncludes) parts.push(labels.title + rule.titleIncludes);
    if (rule.regex) parts.push(labels.regex + rule.regex);
    return parts.join(" · ");
  }

  function ruleRow(rule) {
    var row = document.createElement("div");
    row.className = "row ruleRow";

    var dot = document.createElement("span");
    dot.className = "colorDot " + rule.color;
    row.appendChild(dot);

    var title = document.createElement("span");
    title.className = "rowTitle";
    title.textContent = rule.title || "—";
    row.appendChild(title);

    var summary = document.createElement("span");
    summary.className = "rowDomain";
    summary.textContent = ruleSummary(rule);
    row.appendChild(summary);

    var order = document.createElement("span");
    order.className = "chip";
    order.textContent = "#" + rule.order;
    row.appendChild(order);

    row.appendChild(
      iconButton("edit", "✎", function () {
        openRuleDialog(rule);
      })
    );
    row.appendChild(
      iconButton("del", "✕", function () {
        confirmThen(t.confirmDelete, async function () {
          appState.tabRules = TabRules.remove(appState.tabRules, rule.id);
          if (await persistTabRules()) renderTabRules();
        });
      })
    );
    return row;
  }

  async function applyGroupsToCurrentWindow() {
    var tabs = await chrome.tabs.query({ currentWindow: true });
    var plans = TabRules.planGroups(appState.tabRules, tabs);
    if (!plans.length) {
      showRulesBanner(t.rulesNone);
      return;
    }
    var createdGroups = 0;
    for (var i = 0; i < plans.length; i++) {
      var plan = plans[i];
      if (!plan.tabIds.length) continue;
      if (plan.kind === "domain" && plan.tabIds.length < 2) continue;
      try {
        var gid = await chrome.tabs.group({ tabIds: plan.tabIds });
        await chrome.tabGroups.update(gid, {
          title: plan.title || "Group",
          color: plan.color,
          collapsed: plan.collapsed,
        });
        createdGroups += 1;
      } catch (err) {
        /* grouping is best-effort per group */
      }
    }
    showRulesBanner(fmt(t.rulesApplied, { n: createdGroups }));
  }

  function openRuleDialog(rule) {
    editingRuleId = rule ? rule.id : null;
    $("ruleError").textContent = "";
    $("ruleDomain").value = rule ? rule.domain : "";
    $("ruleUrl").value = rule ? rule.urlIncludes : "";
    $("ruleTitle").value = rule ? rule.titleIncludes : "";
    $("ruleRegex").value = rule ? rule.regex : "";
    $("ruleName").value = rule ? rule.title : "";
    $("ruleColor").value = rule ? rule.color : "grey";
    $("ruleOrder").value = rule ? String(rule.order) : "0";
    $("ruleCollapsed").checked = rule ? rule.collapsed : false;
    $("ruleDialog").showModal();
  }

  async function submitRule(event) {
    event.preventDefault();
    var regex = $("ruleRegex").value.trim();
    if (regex) {
      try {
        new RegExp(regex, "i");
      } catch (err) {
        $("ruleError").textContent = t.ruleInvalidRegex;
        return;
      }
    }
    var rule = {
      id: editingRuleId || undefined,
      domain: $("ruleDomain").value.trim(),
      urlIncludes: $("ruleUrl").value.trim(),
      titleIncludes: $("ruleTitle").value.trim(),
      regex: regex,
      title: $("ruleName").value.trim(),
      color: $("ruleColor").value,
      collapsed: $("ruleCollapsed").checked,
      order: parseInt($("ruleOrder").value, 10) || 0,
    };
    if (!rule.domain && !rule.urlIncludes && !rule.titleIncludes && !rule.regex) {
      $("ruleError").textContent = t.ruleNeedCriteria;
      return;
    }
    appState.tabRules = TabRules.upsert(appState.tabRules, rule);
    $("ruleDialog").close();
    if (await persistTabRules()) renderTabRules();
  }
  return { loadTabRules, persistTabRules, renderTabRules, applyGroupsToCurrentWindow, openRuleDialog, submitRule };
})();
