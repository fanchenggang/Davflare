"use strict";

const { rowNode, showSkeleton, onMasonryResize, renderItems, allSelectedPinned } = (() => {
  /** One checkbox driving multi-select; shift-click selects a filtered range. */
  function pickBox(item) {
    var box = document.createElement("input");
    box.type = "checkbox";
    box.className = "pick";
    box.checked = Boolean(state.sel[item.id]);
    box.setAttribute("aria-label", item.title || item.url);
    box.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      var items = filteredItemsOrdered();
      if (event.shiftKey && state.selAnchor) {
        var ai = -1;
        var bi = -1;
        for (var i = 0; i < items.length; i++) {
          if (items[i].id === state.selAnchor) ai = i;
          if (items[i].id === item.id) bi = i;
        }
        if (ai !== -1 && bi !== -1) {
          for (var k = Math.min(ai, bi); k <= Math.max(ai, bi); k++) {
            state.sel[items[k].id] = true;
          }
        }
      } else if (state.sel[item.id]) {
        delete state.sel[item.id];
      } else {
        state.sel[item.id] = true;
        state.selAnchor = item.id;
      }
      renderItems();
    });
    return box;
  }

  function togglePinBookmark(item) {
    var nextPinned = !item.pinned;
    Studio.commit(Bookmarks.setPinned(state.model, [item.id], nextPinned), null, { clear: false }).then(function (result) {
      if (result === "saved") flashStatus(nextPinned ? t.pinAdd : t.pinRemove);
    });
  }

  function snapshotFor(item) {
    if (!item || !item.id) return null;
    return Snapshots.findByBookmarkId(appState.snapshots, item.id);
  }

  function snapBadgeChip(item) {
    var entry = snapshotFor(item);
    if (!entry) return null;
    var chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip snap";
    chip.textContent = "📷";
    chip.title = t.snapBadge + " · " + BookmarksView.formatRelative(entry.capturedAt, Date.now(), lang);
    chip.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      viewSnapshot(entry);
    });
    return chip;
  }

  function cardMenuNode(item) {
    var wrap = document.createElement("div");
    wrap.className = "cardMenuWrap";
    // 不能用 iconButton：其 stopPropagation 会挡住 document 上的菜单开关委托
    var more = document.createElement("button");
    more.className = "cardMore menuToggle";
    more.type = "button";
    more.setAttribute("aria-haspopup", "true");
    more.setAttribute("aria-expanded", "false");
    more.setAttribute("aria-label", t.moreLabel);
    more.textContent = "⋯";
    var menu = document.createElement("div");
    menu.className = "popMenu";
    menu.appendChild(
      iconButton("menuItem", t.cardEdit, function () {
        closePopMenus();
        openTagDialog(item);
      })
    );
    menu.appendChild(
      iconButton("menuItem", t.cardMove, function () {
        closePopMenus();
        openMoveDialog(item);
      })
    );
    menu.appendChild(
      iconButton("menuItem", t.copyLink, function () {
        closePopMenus();
        copyBookmarkLink(item);
      })
    );
    menu.appendChild(
      iconButton("menuItem", item.pinned ? t.pinRemove : t.pinAdd, function () {
        closePopMenus();
        togglePinBookmark(item);
      })
    );
    var existingSnap = snapshotFor(item);
    if (existingSnap) {
      menu.appendChild(
        iconButton("menuItem", t.snapViewQuick, function () {
          closePopMenus();
          viewSnapshot(existingSnap);
        })
      );
    }
    if (!globalThis.driveLibrary) menu.appendChild(
      iconButton("menuItem", t.cardSnap, function () {
        closePopMenus();
        openTagDialog(item);
        var snap = $("snapSection");
        if (snap && snap.scrollIntoView) snap.scrollIntoView({ block: "nearest" });
      })
    );
    menu.appendChild(
      iconButton("menuItem danger", t.deleteLabel, function () {
        closePopMenus();
        confirmThen(t.confirmDelete, function () {
          deleteBookmarksWithUndo([item.id]);
        });
      })
    );
    wrap.appendChild(more);
    wrap.appendChild(menu);
    return wrap;
  }

  /** Quick actions share the header with the date, keeping the title readable. */
  function cardActionBar(item) {
    function actBtn(cls, glyph, label, onClick) {
      var btn = document.createElement("button");
      btn.className = "cardAct " + cls;
      btn.type = "button";
      btn.title = label;
      btn.setAttribute("aria-label", label);
      btn.textContent = glyph;
      btn.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      });
      return btn;
    }
    var bar = document.createElement("div");
    bar.className = "cardActions";
    bar.appendChild(
      actBtn("open", "↗", t.openBookmark, function () {
        if (Bookmarks.isWebUrl(item.url)) window.open(item.url, "_blank", "noopener,noreferrer");
      })
    );
    // 与行内 📍 不同，这里需要随置顶变化的 ★/☆ + aria-pressed
    var pin = document.createElement("button");
    pin.className = "cardAct pin";
    pin.type = "button";
    pin.title = item.pinned ? t.pinRemove : t.pinAdd;
    pin.setAttribute("aria-label", pin.title);
    pin.setAttribute("aria-pressed", String(Boolean(item.pinned)));
    pin.textContent = item.pinned ? "★" : "☆";
    pin.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      togglePinBookmark(item);
    });
    bar.appendChild(pin);
    bar.appendChild(actBtn("edit","✎",t.cardEdit,function(){openTagDialog(item)}));
    if (!globalThis.driveLibrary) bar.appendChild(
      actBtn("snap", "📷", snapshotFor(item) ? t.snapUpdate : t.cardSnap, function () {
        openTagDialog(item);
        var snap = $("snapSection");
        if (snap && snap.scrollIntoView) snap.scrollIntoView({ block: "nearest" });
      })
    );
    bar.appendChild(
      actBtn("del", "✕", t.deleteLabel, function () {
        confirmThen(t.confirmDelete, function () {
          deleteBookmarksWithUndo([item.id]);
        });
      })
    );
    return bar;
  }

  function cardNode(item) {
    var card = document.createElement("article");
    card.className = "card" + (state.sel[item.id] ? " sel" : "");
    wireBookmarkDrag(card, item);
    Studio.decorate(card,item);

    var link = document.createElement("a");
    link.className = "cardMain";
    if (Bookmarks.isWebUrl(item.url)) link.href = item.url;
    link.target = "_blank";
    link.rel = "noreferrer noopener";
    link.draggable = false; // 拖拽语义交给卡片级 move-to-folder

    // Keep the title and domain on the same baseline grid next to the icon.
    var head = document.createElement("div");
    head.className = "cardHead";
    head.appendChild(faviconNode(item));
    var title = document.createElement("h3");
    title.textContent = item.title || BookmarksView.domainOf(item.url) || item.url;
    title.title = title.textContent;
    head.appendChild(title);

    var domain = document.createElement("p");
    domain.className = "domain";
    domain.textContent = BookmarksView.domainOf(item.url) || item.url;
    domain.title = domain.textContent;
    head.appendChild(domain);
    link.appendChild(head);

    if (item.note) {
      var note = document.createElement("p");
      note.className = "note";
      note.textContent = item.note;
      link.appendChild(note);
    }

    Studio.visual(link, item);
    card.appendChild(link);

    // Keep clickable tags outside the bookmark link.
    var tags = Array.isArray(item.tags) ? item.tags : [];
    if (tags.length || item.reading) {
      var tagRow = document.createElement("div");
      tagRow.className = "cardTags";
      var maxCardTags = 4;
      for (var i = 0; i < tags.length && i < maxCardTags; i++) {
        var tag = document.createElement("span");
        tag.className = "chip tag";
        tag.textContent = tag.title = tags[i];
        Studio.tagChip(tag,tags[i]);
        tagRow.appendChild(tag);
      }
      if (tags.length > maxCardTags) {
        var moreTag = document.createElement("span");
        moreTag.className = "chip tag";
        moreTag.textContent = "+" + (tags.length - maxCardTags);
        moreTag.title = tags.join(", ");
        tagRow.appendChild(moreTag);
      }
      card.appendChild(tagRow);
    }

    var meta = document.createElement("header");
    meta.className = "cardMeta";
    meta.appendChild(pickBox(item));
    // 快照徽章：与列表行一致放进 meta 行，点击直接查看快照
    var snapBadge = snapBadgeChip(item);
    if (snapBadge) meta.appendChild(snapBadge);
    var activity = document.createElement("div");
    activity.className = "cardActivity";
    var folder = document.createElement("span");
    folder.className = "chip folder";
    folder.title = folderLabel(item.folder);
    var caption = document.createElement("span");
    caption.textContent = folder.title;
    folder.append(Studio.glyph("folder"), caption);
    activity.appendChild(folder);
    if (item.pinned) {
      var pin = document.createElement("span");
      pin.className = "chip pin";
      pin.textContent = "📌";
      pin.title = t.pinMark;
      activity.appendChild(pin);
    }
    var time = document.createElement("time");
    time.textContent = BookmarksView.formatWhen(item.added, Date.now(), lang);
    time.title = BookmarksView.formatDate(item.added, lang);
    activity.appendChild(time);
    activity.appendChild(cardActionBar(item));
    meta.appendChild(activity);
    meta.appendChild(cardMenuNode(item));

    card.prepend(meta);
    return card;
  }

  function rowNode(item) {
    var row = document.createElement("div");
    row.className = "row" + (state.sel[item.id] ? " sel" : "");
    wireBookmarkDrag(row, item);
    Studio.decorate(row,item);
    row.appendChild(pickBox(item));
    var link = document.createElement("a");
    link.className = "rowLink";
    if (Bookmarks.isWebUrl(item.url)) link.href = item.url;
    link.target = "_blank";
    link.rel = "noreferrer noopener";
    link.draggable = false;
    link.appendChild(faviconNode(item));
    var main = document.createElement("span");
    main.className = "rowMain";
    var title = document.createElement("span");
    title.className = "rowTitle";
    title.textContent = item.title || BookmarksView.domainOf(item.url) || item.url;
    var domain = document.createElement("span");
    domain.className = "rowDomain";
    domain.textContent = BookmarksView.domainOf(item.url);
    main.appendChild(title);
    if (item.note) {
      var note = document.createElement("span");
      note.className = "rowNote";
      note.textContent = item.note;
      main.appendChild(note);
    }
    main.appendChild(domain);
    link.appendChild(main);
    row.appendChild(link);
    var chips = document.createElement("span");
    chips.className = "rowChips";
    if (item.pinned) {
      var pin = document.createElement("span");
      pin.className = "chip pin";
      pin.textContent = "📌";
      pin.title = t.pinMark;
      chips.appendChild(pin);
    }
    var snapChip = snapBadgeChip(item);
    if (snapChip) chips.appendChild(snapChip);
    var chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = folderLabel(item.folder);
    chips.appendChild(chip);
    var tags = Array.isArray(item.tags) ? item.tags : [];
    for (var i = 0; i < tags.length; i++) {
      var tag = document.createElement("span");
      tag.className = "chip tag";
      tag.textContent = tags[i];
      chips.appendChild(tag);
    }
    row.appendChild(chips);
    var time = document.createElement("time");
    time.textContent = BookmarksView.formatWhen(item.added, Date.now(), lang);
    time.title = BookmarksView.formatDate(item.added, lang);
    row.appendChild(time);
    // 不用 iconButton：需要随置顶状态变化的 title/aria-pressed
    var pinBtn = document.createElement("button");
    pinBtn.className = "pin";
    pinBtn.type = "button";
    pinBtn.title = item.pinned ? t.pinRemove : t.pinAdd;
    pinBtn.setAttribute("aria-label", pinBtn.title);
    pinBtn.setAttribute("aria-pressed", String(Boolean(item.pinned)));
    pinBtn.textContent = item.pinned ? "📍" : "📌";
    pinBtn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      togglePinBookmark(item);
    });
    row.appendChild(pinBtn);
    row.appendChild(
      iconButton("edit", "✎", function () {
        openTagDialog(item);
      })
    );
    row.appendChild(
      iconButton("del", "✕", function () {
        confirmThen(t.confirmDelete, function () {
          deleteBookmarksWithUndo([item.id]);
        });
      })
    );
    return row;
  }

  /**
   * First-load placeholder: shimmering card/row skeletons so the library
   * paints structure instantly. Skipped when a cached render is already on
   * screen (refresh happens after renderFromCache in the normal boot path).
   */
  function showSkeleton() {
    var cards = $("cards");
    var rows = $("rows");
    var empty = $("emptyState");
    if (empty) empty.classList.add("hidden");
    if (state.view !== "list") {
      rows.classList.add("hidden");
      cards.classList.remove("hidden");
      if (cards.children.length) return;
      for (var i = 0; i < 8; i++) {
        var card = document.createElement("div");
        card.className = "card skel";
        card.setAttribute("aria-hidden", "true");
        card.innerHTML =
          '<div class="skelDot"></div>' +
          '<div class="skelLine w70"></div>' +
          '<div class="skelLine w45"></div>';
        cards.appendChild(card);
      }
    } else {
      cards.classList.add("hidden");
      rows.classList.remove("hidden");
      if (rows.children.length) return;
      for (var j = 0; j < 8; j++) {
        var row = document.createElement("div");
        row.className = "row skel";
        row.setAttribute("aria-hidden", "true");
        row.innerHTML = '<div class="skelDot"></div><div class="skelLine w70"></div>';
        rows.appendChild(row);
      }
    }
  }

  /* ---------- masonry（瀑布流：最短列优先 + 内容高度自适应） ---------- */

  var masonryResizeFrame = null;

  // Share sizing with the tiles view, including compact density.
  function planMasonryColumns(width) {
    if (!width) return 1;
    var style = getComputedStyle($("cards"));
    var gap = parseFloat(style.columnGap) || 0;
    var minWidth = parseFloat(style.getPropertyValue("--card-min-width")) || width;
    return Math.max(1, Math.floor((width + gap) / (minWidth + gap)));
  }

  /**
   * Card height estimate for shortest-column-first distribution (px). Real
   * heights come from content; the ladder below only needs to be monotonic —
   * notes add two lines, each ~3 tags add a wrap row.
   */
  function estimateCardHeight(item) {
    var compact = document.body.dataset.density === "compact";
    var base = (compact ? 94 : 112) + (item.cover ? 110 : 0);
    if (item.note) base += compact ? 24 : 40;
    var tags = (item.tags || []).length;
    var chips = Math.min(tags, 5) + (item.reading ? 1 : 0);
    base += Math.ceil(chips / 3) * (compact ? 22 : 26);
    return base;
  }

  function renderMasonry(items) {
    var cards = $("cards");
    cards.textContent = "";
    var width = cards.clientWidth || 0;
    var colCount = planMasonryColumns(width);
    var cols = [];
    var heights = [];
    for (var c = 0; c < colCount; c++) {
      var col = document.createElement("div");
      col.className = "masonryCol";
      cards.appendChild(col);
      cols.push(col);
      heights.push(0);
    }
    for (var i = 0; i < items.length; i++) {
      var idx = 0;
      for (var h = 1; h < heights.length; h++) {
        if (heights[h] < heights[idx]) idx = h;
      }
      var cardEl = cardNode(items[i]);
      cardEl.dataset.idx = String(i); // 筛选序号，键盘导航按行优先行走
      cols[idx].appendChild(cardEl);
      heights[idx] += estimateCardHeight(items[i]);
    }
  }

  function onMasonryResize() {
    if (appState.view !== "bookmarks" || state.view !== "grid") return;
    if (masonryResizeFrame !== null) return;
    masonryResizeFrame = requestAnimationFrame(function () {
      masonryResizeFrame = null;
      const cards = $("cards");
      if (appState.view === "bookmarks" && state.view === "grid" &&
          cards.childElementCount !== planMasonryColumns(cards.clientWidth)) renderItems();
    });
  }

  function renderItems() {
    if ($("filterSummary")) renderFilterSummary();
    var items = filteredItemsOrdered();

    var cards = $("cards");
    var rows = $("rows");
    cards.textContent = "";
    rows.textContent = "";
    items=Studio.page(items);
    var isGrid = state.view !== "list";
    var tiled = state.view === "tiles" || state.view === "gallery";
    cards.classList.toggle("tiles", tiled);
    cards.classList.toggle("gallery", state.view === "gallery");
    cards.classList.toggle("hidden", !isGrid);
    rows.classList.toggle("hidden", isGrid);

    var virtual=!isGrid && items.length>120;
    VirtualRows.render(virtual?items:null);
    if (tiled) items.forEach(function(item,i){
      var tile=cardNode(item); tile.dataset.idx=String(i); cards.appendChild(tile);
    });
    else if (isGrid) renderMasonry(items);
    else if(!virtual) {
      for (var i = 0; i < items.length; i++) {
        var rowEl = rowNode(items[i]);
        rowEl.dataset.idx = String(i);
        rows.appendChild(rowEl);
      }
    }

    if(!virtual) Studio.finishItems();
    var selecting = selectedExistingIds().length > 0;
    cards.classList.toggle("selecting", selecting);
    rows.classList.toggle("selecting", selecting);

    var empty = $("emptyState");
    if (!items.length && state.unavailable) {
      empty.classList.add("hidden");
    } else if (!items.length) {
      if (liveBookmarks().length === 0) {
        renderEmptyState(empty, {
          art: "library",
          title: t.emptyTitle,
          desc: t.emptyDesc,
          actions: [
            { label: t.add, kind: "primary", onClick: openAddDialog },
            { label: t.import, kind: "ghost", onClick: openImportDialog },
          ],
        });
      } else if (state.filter.kind === "folder") {
        renderEmptyState(empty, {
          art: "search",
          title: t.emptyFolderTitle,
          desc: t.emptyFilter,
          actions: [{ label: t.clearFilter, kind: "ghost", onClick: resetFilters }],
        });
      } else if (state.filter.kind === "tag") {
        renderEmptyState(empty, {
          art: "search",
          title: t.emptyTagTitle,
          desc: t.emptyFilter,
          actions: [{ label: t.clearFilter, kind: "ghost", onClick: resetFilters }],
        });
      } else if (state.filter.kind === "pinned") {
        renderEmptyState(empty, {
          art: "search",
          title: t.emptyPinnedTitle,
          desc: t.emptyFilter,
          actions: [{ label: t.clearFilter, kind: "ghost", onClick: resetFilters }],
        });
      } else {
        renderEmptyState(empty, {
          art: "search",
          title: t.emptyFilter,
          actions: [
            { label: t.add, kind: "primary", onClick: openAddDialog },
            { label: t.clearFilter, kind: "ghost", onClick: resetFilters },
          ],
        });
      }
    } else {
      empty.classList.add("hidden");
    }
    updateBatchBar();
  }

  /* ---------- batch bar (#63) ---------- */

  function allSelectedPinned(ids) {
    var byId = Object.create(null);
    for (var i = 0; i < state.model.bookmarks.length; i++) {
      byId[state.model.bookmarks[i].id] = state.model.bookmarks[i];
    }
    for (var j = 0; j < ids.length; j++) {
      if (!byId[ids[j]] || !byId[ids[j]].pinned) return false;
    }
    return ids.length > 0;
  }
  return { rowNode, showSkeleton, onMasonryResize, renderItems, allSelectedPinned };
})();
