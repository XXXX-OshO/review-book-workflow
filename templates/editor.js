(function () {
  const textSelector = [
    ".cover-brand",
    ".cover-title",
    ".cover-subtitle",
    ".cover-tagline",
    ".name-box",
    ".copyright-badge",
    ".standard-panel h1",
    ".standard-panel p",
    ".copyright-rules span",
    ".toc-panel h1",
    ".toc-subtitle",
    ".toc-row b",
    ".toc-row span",
    ".word-label",
    ".mission-title",
    ".match-tile b",
    ".word-bank b",
    ".word-bank span",
    ".letter-badge",
    ".phonics-word",
    ".copy-letter-card",
    ".copy-caption",
    ".copy-example.blank span",
    ".sight-word",
    ".sight-example span",
    ".sight-mini span",
    ".speech",
    ".page-number"
  ].join(",");

  const imageSelector = [
    ".asset-img",
    ".design-img",
    ".editor-inserted-image"
  ].join(",");

  const priorityLayoutSelector = [
    textSelector,
    imageSelector,
    ".page",
    ".page-shell",
    ".sheet",
    ".picnic-scene",
    ".picnic-sun",
    ".picnic-birds",
    ".picnic-blanket",
    ".picnic-word",
    ".picnic-pin",
    ".match-tile",
    ".mission-board",
    ".letter-lab-card",
    ".sound-stop",
    ".copy-card",
    ".copy-practice-row",
    ".sight-mini",
    ".sentence-task"
  ].join(",");

  const legacyStorageKey = `review-book-edit:${location.pathname}`;
  const storageKey = `${legacyStorageKey}:${editorBuildHash()}`;
  let mode = "text";
  let selected = null;
  let selectedSet = new Set();
  let selectionBox = null;
  let selectionLabel = null;
  let resizeHandle = null;
  let imageInput = null;
  let colorInput = null;
  let imageAction = "replace";
  let cropMode = false;
  let undoStack = [];
  let redoStack = [];
  let isRestoringHistory = false;
  let colorPreviewBefore = "";
  const boundLayoutNodes = new WeakSet();

  function setupToolbar() {
    const toolbar = document.createElement("div");
    toolbar.className = "edit-toolbar";
    toolbar.innerHTML = `
      <strong>Teacher Edit Mode</strong>
      <button class="primary" data-action="save-editable">保存可编辑 HTML</button>
      <button data-action="undo" disabled>撤回</button>
      <button data-action="redo" disabled>重做</button>
      <button class="mode active" data-action="mode-text">文字编辑</button>
      <button class="mode" data-action="mode-layout">移动/缩放</button>
      <button data-action="insert-image">插入图片</button>
      <button data-action="replace-image">替换图片</button>
      <button data-action="delete-selected">删除</button>
      <button data-action="duplicate-selected">复制一份</button>
      <label class="edit-color-control">改颜色 <input type="color" value="#ffffff" data-action="color"></label>
      <button data-action="color-confirm">确认颜色</button>
      <button data-action="color-cancel">取消颜色</button>
      <button data-action="rotate-left">左转</button>
      <button data-action="rotate-right">右转</button>
      <button data-action="rotate-reset">角度归零</button>
      <button data-action="layer-up">上一层</button>
      <button data-action="layer-down">下一层</button>
      <button data-action="crop-toggle">修剪图片</button>
      <button class="crop-tool" data-action="crop-zoom-in">裁剪+</button>
      <button class="crop-tool" data-action="crop-zoom-out">裁剪-</button>
      <button class="crop-tool" data-action="crop-left">左</button>
      <button class="crop-tool" data-action="crop-right">右</button>
      <button class="crop-tool" data-action="crop-up">上</button>
      <button class="crop-tool" data-action="crop-down">下</button>
      <button data-action="hide-selected">隐藏/显示</button>
      <button data-action="export-clean">导出 HTML</button>
      <button data-action="preview">预览/编辑</button>
      <button data-action="print">导出原彩 PDF</button>
      <button data-action="reset">重置本地修改</button>
      <span class="edit-hint">移动模式：单选拖拽；Shift/Cmd 多选；右下角缩放。文字缩放会同步变大。</span>
    `;
    colorInput = toolbar.querySelector("input[type='color']");
    colorInput.addEventListener("pointerdown", beginColorPreview);
    colorInput.addEventListener("focus", beginColorPreview);
    colorInput.addEventListener("input", () => applyColorToSelection(colorInput.value, false));
    colorInput.addEventListener("change", commitColorPreview);
    toolbar.addEventListener("click", event => {
      const action = event.target && event.target.dataset ? event.target.dataset.action : "";
      if (!action || action === "color") return;
      if (action === "undo") undoEdit();
      if (action === "redo") redoEdit();
      if (action === "save-editable") saveEditableHtml();
      if (action === "export-clean") exportCleanHtml();
      if (action === "mode-text") setMode("text");
      if (action === "mode-layout") setMode("layout");
      if (action === "insert-image") insertImage();
      if (action === "replace-image") replaceSelectedImage();
      if (action === "delete-selected") deleteSelection();
      if (action === "duplicate-selected") duplicateSelection();
      if (action === "color-confirm") commitColorPreview();
      if (action === "color-cancel") cancelColorPreview();
      if (action === "rotate-left") rotateSelection(-15);
      if (action === "rotate-right") rotateSelection(15);
      if (action === "rotate-reset") resetSelectionRotation();
      if (action === "layer-up") moveSelectionLayer(1);
      if (action === "layer-down") moveSelectionLayer(-1);
      if (action === "crop-toggle") toggleCropMode();
      if (action.startsWith("crop-")) adjustCrop(action);
      if (action === "hide-selected") toggleSelectedVisibility();
      if (action === "preview") {
        document.body.classList.toggle("edit-preview");
        clearSelection();
      }
      if (action === "print") window.print();
      if (action === "reset") {
        localStorage.removeItem(storageKey);
        localStorage.removeItem(legacyStorageKey);
        location.reload();
      }
    });
    document.body.prepend(toolbar);
  }

  function setupInputs() {
    imageInput = document.createElement("input");
    imageInput.type = "file";
    imageInput.accept = "image/*";
    imageInput.multiple = true;
    imageInput.hidden = true;
    imageInput.addEventListener("change", async () => {
      const files = Array.from(imageInput.files || []);
      if (!files.length) return;
      const urls = await Promise.all(files.map(readFileAsDataUrl));
      if (imageAction === "insert") {
        urls.forEach((url, index) => createInsertedImage(url, index));
      } else {
        replaceSelectionWithImage(urls[0]);
      }
      imageInput.value = "";
      persistEdits();
      updateSelectionBox();
    });
    document.body.appendChild(imageInput);
  }

  function setupSelectionBox() {
    selectionBox = document.createElement("div");
    selectionBox.className = "edit-selection-box";
    selectionLabel = document.createElement("div");
    selectionLabel.className = "edit-selection-label";
    resizeHandle = document.createElement("div");
    resizeHandle.className = "edit-resize-handle";
    selectionBox.append(selectionLabel, resizeHandle);
    document.body.appendChild(selectionBox);

    resizeHandle.addEventListener("pointerdown", event => {
      if (!selectedSet.size || document.body.classList.contains("edit-preview")) return;
      event.preventDefault();
      event.stopPropagation();
      beginResize(event);
    });
  }

  function setMode(nextMode) {
    mode = nextMode;
    document.body.classList.toggle("layout-mode", mode === "layout");
    document.body.classList.toggle("text-mode", mode === "text");
    document.querySelectorAll("[data-editable-text='true']").forEach(node => {
      if (mode === "text" && !document.body.classList.contains("edit-preview")) {
        node.setAttribute("contenteditable", "true");
      } else {
        node.removeAttribute("contenteditable");
      }
    });
    document.querySelectorAll(".edit-toolbar .mode").forEach(button => button.classList.remove("active"));
    document.querySelector(`.edit-toolbar [data-action="mode-${nextMode}"]`)?.classList.add("active");
    clearSelection();
  }

  function makeEditable() {
    document.body.classList.add("teacher-editable", "text-mode");
    document.querySelectorAll(textSelector).forEach(node => {
      if (!node.textContent.trim()) return;
      node.setAttribute("contenteditable", "true");
      node.setAttribute("spellcheck", "false");
      node.dataset.editableText = "true";
      node.addEventListener("input", persistEdits);
    });

    document.querySelectorAll(priorityLayoutSelector).forEach(markLayoutTarget);
    document.querySelectorAll("#book .page, #book .page *").forEach(markLayoutTarget);
    bindLayoutTargets(document);

    document.addEventListener("click", event => {
      if (mode !== "layout") return;
      if (event.target.closest(".edit-toolbar") || event.target.closest(".edit-selection-box")) return;
      if (!event.target.closest("[data-layout-target='true']")) clearSelection();
    });
    document.addEventListener("keydown", event => {
      const isUndoKey = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z";
      if (isUndoKey) {
        event.preventDefault();
        if (event.shiftKey) redoEdit();
        else undoEdit();
        return;
      }
      if (mode !== "layout" || !selectedSet.size) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        deleteSelection();
      }
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const dx = event.key === "ArrowLeft" ? -step : (event.key === "ArrowRight" ? step : 0);
        const dy = event.key === "ArrowUp" ? -step : (event.key === "ArrowDown" ? step : 0);
        nudgeSelection(dx, dy);
      }
    });
    window.addEventListener("scroll", updateSelectionBox, true);
    window.addEventListener("resize", updateSelectionBox);
  }

  function bindLayoutTargets(root) {
    root.querySelectorAll("[data-layout-target='true']").forEach(node => {
      if (boundLayoutNodes.has(node)) return;
      boundLayoutNodes.add(node);
      node.dataset.editorBound = "true";
      node.addEventListener("dblclick", event => {
        if (document.body.classList.contains("edit-preview")) return;
        event.preventDefault();
        event.stopPropagation();
        selectElement(node, event.shiftKey || event.metaKey || event.ctrlKey);
        if (node.tagName === "IMG") replaceSelectedImage();
      });
      node.addEventListener("pointerdown", event => {
        if (mode !== "layout" || document.body.classList.contains("edit-preview")) return;
        if (event.target === resizeHandle) return;
        event.preventDefault();
        event.stopPropagation();
        const additive = event.shiftKey || event.metaKey || event.ctrlKey;
        if (selectedSet.has(node) && !additive && selectedSet.size > 1) {
          selected = node;
          syncSelectedClasses();
          syncColorInput();
          updateSelectionBox();
        } else {
          selectElement(node, additive);
        }
        beginDrag(event, node);
      });
    });
  }

  function markLayoutTarget(node) {
    if (!node || node.closest(".edit-toolbar") || node.closest(".edit-selection-box")) return;
    if (["SCRIPT", "STYLE", "BR"].includes(node.tagName)) return;
    node.dataset.layoutTarget = "true";
    if (node.tagName === "IMG") {
      node.dataset.editableImage = "true";
      node.title = "Double-click to replace image";
    }
  }

  function selectElement(node, additive) {
    if (!node || !node.isConnected) return;
    if (!additive) selectedSet.clear();
    if (additive && selectedSet.has(node)) {
      selectedSet.delete(node);
      if (selected === node) selected = selectedNodes().at(-1) || null;
    } else {
      selectedSet.add(node);
      selected = node;
    }
    syncSelectedClasses();
    syncColorInput();
    updateSelectionBox();
  }

  function selectedNodes() {
    return Array.from(selectedSet).filter(node => node && node.isConnected);
  }

  function clearSelection() {
    selectedSet.clear();
    selected = null;
    syncSelectedClasses();
    if (selectionBox) selectionBox.classList.remove("visible");
  }

  function syncSelectedClasses() {
    document.querySelectorAll("[data-edit-selected='true']").forEach(node => {
      if (!selectedSet.has(node)) node.removeAttribute("data-edit-selected");
    });
    selectedSet.forEach(node => node.dataset.editSelected = "true");
  }

  function selectionRect() {
    const rects = selectedNodes()
      .map(node => node.getBoundingClientRect())
      .filter(rect => rect.width || rect.height);
    if (!rects.length) return null;
    const left = Math.min(...rects.map(rect => rect.left));
    const top = Math.min(...rects.map(rect => rect.top));
    const right = Math.max(...rects.map(rect => rect.right));
    const bottom = Math.max(...rects.map(rect => rect.bottom));
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function updateSelectionBox() {
    const rect = selectionRect();
    if (!rect || !selectionBox || document.body.classList.contains("edit-preview")) {
      selectionBox?.classList.remove("visible");
      return;
    }
    selectionBox.style.left = `${rect.left + window.scrollX}px`;
    selectionBox.style.top = `${rect.top + window.scrollY}px`;
    selectionBox.style.width = `${rect.width}px`;
    selectionBox.style.height = `${rect.height}px`;
    selectionLabel.textContent = selectedSet.size > 1 ? `${selectedSet.size} selected` : selectedName(selected);
    selectionBox.classList.toggle("multi", selectedSet.size > 1);
    selectionBox.classList.add("visible");
  }

  function selectedName(node) {
    if (!node) return "";
    if (node.tagName === "IMG") return "Image";
    if (node.classList.contains("picnic-blanket")) return "Blanket";
    if (node.classList.contains("picnic-scene")) return "Background";
    return node.className ? String(node.className).split(/\s+/)[0] : node.tagName.toLowerCase();
  }

  function getTranslate(node) {
    const value = node.style.translate || "0px 0px";
    const parts = value.split(/\s+/);
    return {
      x: parseFloat(parts[0]) || 0,
      y: parseFloat(parts[1]) || 0
    };
  }

  function setTranslate(node, x, y) {
    node.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
    node.dataset.editMoveX = String(Math.round(x));
    node.dataset.editMoveY = String(Math.round(y));
  }

  function nudgeSelection(dx, dy) {
    selectedNodes().forEach(node => {
      const current = getTranslate(node);
      setTranslate(node, current.x + dx, current.y + dy);
    });
    persistEdits();
    updateSelectionBox();
  }

  function beginDrag(event, pointerNode) {
    if (!selectedSet.has(pointerNode)) selectElement(pointerNode, false);
    const nodes = selectedNodes();
    const start = { x: event.clientX, y: event.clientY };
    const originals = nodes.map(node => ({ node, translate: getTranslate(node) }));
    pointerNode.setPointerCapture?.(event.pointerId);

    function move(moveEvent) {
      const dx = moveEvent.clientX - start.x;
      const dy = moveEvent.clientY - start.y;
      originals.forEach(item => {
        setTranslate(item.node, item.translate.x + dx, item.translate.y + dy);
      });
      updateSelectionBox();
    }

    function end() {
      pointerNode.removeEventListener("pointermove", move);
      pointerNode.removeEventListener("pointerup", end);
      pointerNode.removeEventListener("pointercancel", end);
      persistEdits();
    }

    pointerNode.addEventListener("pointermove", move);
    pointerNode.addEventListener("pointerup", end);
    pointerNode.addEventListener("pointercancel", end);
  }

  function beginResize(event) {
    const nodes = selectedNodes();
    const group = selectionRect();
    if (!group) return;
    const start = { x: event.clientX, y: event.clientY };
    const originals = nodes.map(node => {
      const rect = node.getBoundingClientRect();
      return {
        node,
        rect,
        translate: getTranslate(node),
        width: rect.width,
        height: rect.height,
        fontSize: parseFloat(getComputedStyle(node).fontSize) || 0,
        textChildren: Array.from(node.querySelectorAll("[data-editable-text='true']")).map(child => ({
          child,
          fontSize: parseFloat(getComputedStyle(child).fontSize) || 0
        }))
      };
    });
    resizeHandle.setPointerCapture?.(event.pointerId);

    function move(moveEvent) {
      const nextWidth = Math.max(12, group.width + moveEvent.clientX - start.x);
      const nextHeight = Math.max(12, group.height + moveEvent.clientY - start.y);
      const scaleX = nextWidth / Math.max(1, group.width);
      const scaleY = nextHeight / Math.max(1, group.height);
      const fontScale = Math.max(0.25, (scaleX + scaleY) / 2);

      originals.forEach(item => {
        const relX = item.rect.left - group.left;
        const relY = item.rect.top - group.top;
        const nextLeft = group.left + relX * scaleX;
        const nextTop = group.top + relY * scaleY;
        setTranslate(
          item.node,
          item.translate.x + nextLeft - item.rect.left,
          item.translate.y + nextTop - item.rect.top
        );
        item.node.style.width = `${Math.round(Math.max(8, item.width * scaleX))}px`;
        item.node.style.height = `${Math.round(Math.max(8, item.height * scaleY))}px`;
        item.node.dataset.editWidth = String(Math.round(Math.max(8, item.width * scaleX)));
        item.node.dataset.editHeight = String(Math.round(Math.max(8, item.height * scaleY)));
        if (item.node.dataset.editableText === "true" && item.fontSize) {
          item.node.style.fontSize = `${Math.max(6, item.fontSize * fontScale).toFixed(2)}px`;
          item.node.dataset.editFontSize = item.node.style.fontSize;
        }
        item.textChildren.forEach(text => {
          if (!text.fontSize) return;
          text.child.style.fontSize = `${Math.max(6, text.fontSize * fontScale).toFixed(2)}px`;
          text.child.dataset.editFontSize = text.child.style.fontSize;
        });
      });
      updateSelectionBox();
    }

    function end() {
      resizeHandle.removeEventListener("pointermove", move);
      resizeHandle.removeEventListener("pointerup", end);
      resizeHandle.removeEventListener("pointercancel", end);
      persistEdits();
    }

    resizeHandle.addEventListener("pointermove", move);
    resizeHandle.addEventListener("pointerup", end);
    resizeHandle.addEventListener("pointercancel", end);
  }

  function insertImage() {
    imageAction = "insert";
    imageInput?.click();
  }

  function replaceSelectedImage() {
    if (!selectedSet.size) {
      alert("请先在移动/缩放模式里选中要替换的图片、背景或形状。");
      return;
    }
    imageAction = "replace";
    imageInput?.click();
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function replaceSelectionWithImage(url) {
    selectedNodes().forEach(node => {
      if (node.tagName === "IMG") {
        node.setAttribute("src", url);
      } else {
        node.style.backgroundImage = `url("${url}")`;
        node.style.backgroundSize = node.classList.contains("picnic-blanket") ? "100% 100%" : "cover";
        node.style.backgroundPosition = "center";
        node.style.backgroundRepeat = "no-repeat";
      }
      node.dataset.embeddedImage = "true";
    });
  }

  function currentPage() {
    if (selected) return selected.closest(".page") || document.querySelector("#book .page");
    const pages = Array.from(document.querySelectorAll("#book .page"));
    const viewportMiddle = window.scrollY + window.innerHeight / 2;
    return pages.find(page => {
      const rect = page.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      const bottom = rect.bottom + window.scrollY;
      return viewportMiddle >= top && viewportMiddle <= bottom;
    }) || pages[0];
  }

  function createInsertedImage(url, index) {
    const page = currentPage();
    if (!page) return;
    const rect = page.getBoundingClientRect();
    const img = document.createElement("img");
    img.className = "asset-img editor-inserted-image";
    img.src = url;
    img.alt = "";
    img.style.position = "absolute";
    img.style.left = `${Math.max(24, rect.width / 2 - 70 + index * 18)}px`;
    img.style.top = `${Math.max(24, Math.min(rect.height - 120, rect.height / 2 - 50 + index * 18))}px`;
    img.style.width = "140px";
    img.style.height = "100px";
    img.style.objectFit = "contain";
    img.style.zIndex = "900";
    img.dataset.insertedImage = "true";
    markLayoutTarget(img);
    page.appendChild(img);
    bindLayoutTargets(page);
    clearSelection();
    selectElement(img, false);
  }

  function syncColorInput() {
    if (!colorInput || !selected) return;
    const computed = getComputedStyle(selected);
    const color = selected.dataset.editableText === "true" ? computed.color : computed.backgroundColor;
    colorInput.value = rgbToHex(color) || "#ffffff";
  }

  function beginColorPreview() {
    if (!selectedSet.size) return;
    if (!colorPreviewBefore) colorPreviewBefore = getBookHtml();
  }

  function commitColorPreview() {
    if (!colorPreviewBefore) return;
    commitHistory(colorPreviewBefore);
    colorPreviewBefore = "";
  }

  function cancelColorPreview() {
    if (!colorPreviewBefore) return;
    const snapshot = colorPreviewBefore;
    colorPreviewBefore = "";
    restoreHistorySnapshot(snapshot);
  }

  function applyColorToSelection(color, commit = true) {
    selectedNodes().forEach(node => applyColor(node, color));
    persistEdits(commit);
    updateSelectionBox();
  }

  function applyColor(node, color) {
    if (node.matches("[data-editable-text='true'], .word-label, .speech, .page-number")) {
      node.style.color = color;
    } else {
      node.style.background = color;
      node.style.backgroundImage = "none";
    }
  }

  function getRotation(node) {
    const value = node.style.rotate || node.dataset.editRotation || "0deg";
    return parseFloat(value) || 0;
  }

  function setRotation(node, degrees) {
    const rounded = Math.round(degrees * 10) / 10;
    node.style.rotate = `${rounded}deg`;
    node.dataset.editRotation = String(rounded);
  }

  function rotateSelection(delta) {
    if (!selectedSet.size) {
      alert("请先在移动/缩放模式里选中要旋转的元素。");
      return;
    }
    selectedNodes().forEach(node => setRotation(node, getRotation(node) + delta));
    persistEdits();
    updateSelectionBox();
  }

  function resetSelectionRotation() {
    if (!selectedSet.size) {
      alert("请先在移动/缩放模式里选中要恢复角度的元素。");
      return;
    }
    selectedNodes().forEach(node => setRotation(node, 0));
    persistEdits();
    updateSelectionBox();
  }

  function makeLayerable(node) {
    const computed = getComputedStyle(node);
    if (computed.position === "static") node.style.position = "relative";
  }

  function currentZIndex(node) {
    const parsed = Number.parseInt(getComputedStyle(node).zIndex, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function moveSelectionLayer(delta) {
    if (!selectedSet.size) {
      alert("请先在移动/缩放模式里选中要调整层级的元素。");
      return;
    }
    selectedNodes().forEach(node => {
      makeLayerable(node);
      const zIndex = String(Math.max(0, currentZIndex(node) + delta));
      node.style.zIndex = zIndex;
      node.dataset.editZIndex = zIndex;
    });
    persistEdits();
    updateSelectionBox();
  }

  function deleteSelection() {
    const nodes = selectedNodes();
    if (!nodes.length) {
      alert("请先在移动/缩放模式里选中要删除的元素。");
      return;
    }
    if (nodes.some(node => node.classList.contains("page")) && !confirm("已选中整页，确定删除吗？")) return;
    nodes.forEach(node => node.remove());
    clearSelection();
    persistEdits();
  }

  function duplicateSelection() {
    const nodes = selectedNodes();
    if (!nodes.length) {
      alert("请先在移动/缩放模式里选中要复制的元素。");
      return;
    }
    const clones = [];
    nodes.forEach(node => {
      if (node.classList.contains("page")) return;
      const clone = node.cloneNode(true);
      clone.removeAttribute("data-edit-selected");
      clone.dataset.editorBound = "true";
      const current = getTranslate(node);
      setTranslate(clone, current.x + 16, current.y + 16);
      makeLayerable(clone);
      clone.style.zIndex = String(currentZIndex(node) + 1);
      clone.dataset.editZIndex = clone.style.zIndex;
      node.after(clone);
      prepareEditableClone(clone);
      markLayoutTarget(clone);
      clone.querySelectorAll("*").forEach(markLayoutTarget);
      bindLayoutTargets(clone.parentElement || document);
      clones.push(clone);
    });
    if (!clones.length) return;
    clearSelection();
    clones.forEach(clone => selectElement(clone, true));
    persistEdits();
    updateSelectionBox();
  }

  function prepareEditableClone(root) {
    const candidates = [root].concat(Array.from(root.querySelectorAll(textSelector)));
    candidates.forEach(node => {
      if (!node.matches || !node.matches(textSelector) || !node.textContent.trim()) return;
      node.dataset.editableText = "true";
      node.setAttribute("spellcheck", "false");
      if (mode === "text" && !document.body.classList.contains("edit-preview")) {
        node.setAttribute("contenteditable", "true");
      } else {
        node.removeAttribute("contenteditable");
      }
      node.addEventListener("input", () => persistEdits());
    });
  }

  function toggleSelectedVisibility() {
    if (!selectedSet.size) {
      alert("请先在移动/缩放模式里选中要隐藏或显示的元素。");
      return;
    }
    selectedNodes().forEach(node => {
      const hidden = node.dataset.editHidden === "true";
      node.dataset.editHidden = hidden ? "false" : "true";
    });
    persistEdits();
    updateSelectionBox();
  }

  function toggleCropMode() {
    cropMode = !cropMode;
    document.body.classList.toggle("crop-mode", cropMode);
    document.querySelector("[data-action='crop-toggle']")?.classList.toggle("active", cropMode);
    selectedNodes().forEach(prepareCropTarget);
    updateSelectionBox();
  }

  function prepareCropTarget(node) {
    if (node.tagName === "IMG") {
      node.style.objectFit = "cover";
      node.style.objectPosition = node.style.objectPosition || "50% 50%";
      node.dataset.cropX = node.dataset.cropX || "50";
      node.dataset.cropY = node.dataset.cropY || "50";
      node.dataset.cropZoom = node.dataset.cropZoom || "100";
    } else if (node.style.backgroundImage && node.style.backgroundImage !== "none") {
      node.style.backgroundPosition = node.style.backgroundPosition || "50% 50%";
      node.style.backgroundSize = node.style.backgroundSize || "cover";
      node.dataset.cropX = node.dataset.cropX || "50";
      node.dataset.cropY = node.dataset.cropY || "50";
      node.dataset.cropZoom = node.dataset.cropZoom || "100";
    }
  }

  function adjustCrop(action) {
    if (!selectedSet.size) {
      alert("请先选中要修剪的图片或带背景图的元素。");
      return;
    }
    selectedNodes().forEach(node => {
      prepareCropTarget(node);
      const crop = {
        x: Number(node.dataset.cropX || 50),
        y: Number(node.dataset.cropY || 50),
        zoom: Number(node.dataset.cropZoom || 100)
      };
      if (action === "crop-zoom-in") crop.zoom += 10;
      if (action === "crop-zoom-out") crop.zoom = Math.max(40, crop.zoom - 10);
      if (action === "crop-left") crop.x = Math.max(0, crop.x - 5);
      if (action === "crop-right") crop.x = Math.min(100, crop.x + 5);
      if (action === "crop-up") crop.y = Math.max(0, crop.y - 5);
      if (action === "crop-down") crop.y = Math.min(100, crop.y + 5);
      node.dataset.cropX = String(crop.x);
      node.dataset.cropY = String(crop.y);
      node.dataset.cropZoom = String(crop.zoom);
      if (node.tagName === "IMG") {
        node.style.objectFit = "cover";
        node.style.objectPosition = `${crop.x}% ${crop.y}%`;
        node.style.scale = `${crop.zoom / 100}`;
      } else {
        node.style.backgroundPosition = `${crop.x}% ${crop.y}%`;
        node.style.backgroundSize = `${crop.zoom}%`;
      }
    });
    persistEdits();
    updateSelectionBox();
  }

  function rgbToHex(value) {
    const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!match) return "";
    return `#${[match[1], match[2], match[3]].map(channel => {
      return Number(channel).toString(16).padStart(2, "0");
    }).join("")}`;
  }

  function editorBuildHash() {
    const lesson = window.__LESSON_DATA__ || {};
    const meta = lesson.metadata || {};
    const pages = lesson.bookStructure?.pageOrder || [];
    const signature = [
      meta.generatedAt || "",
      meta.course || "",
      meta.level || "",
      meta.unit || "",
      meta.learningCycle || "",
      pages.length,
      pages.map(page => `${page.pageNo}:${page.pageType}`).join("|")
    ].join("::");
    let hash = 0;
    for (let index = 0; index < signature.length; index += 1) {
      hash = ((hash << 5) - hash + signature.charCodeAt(index)) | 0;
    }
    return Math.abs(hash).toString(36);
  }

  function getBookHtml() {
    const book = document.getElementById("book");
    return book ? book.innerHTML : "";
  }

  function persistEdits(addHistory = true) {
    const book = document.getElementById("book");
    if (!book) return;
    localStorage.setItem(storageKey, book.innerHTML);
    if (addHistory) commitHistory();
  }

  function initHistory() {
    const current = getBookHtml();
    undoStack = current ? [current] : [];
    redoStack = [];
    updateHistoryButtons();
  }

  function commitHistory(beforeSnapshot) {
    if (isRestoringHistory) return;
    const current = getBookHtml();
    if (!current) return;
    if (beforeSnapshot && undoStack.at(-1) !== beforeSnapshot) {
      undoStack.push(beforeSnapshot);
    }
    if (undoStack.at(-1) !== current) {
      undoStack.push(current);
    }
    if (undoStack.length > 80) undoStack = undoStack.slice(-80);
    redoStack = [];
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    const toolbar = document.querySelector(".edit-toolbar");
    if (!toolbar) return;
    const undoButton = toolbar.querySelector("[data-action='undo']");
    const redoButton = toolbar.querySelector("[data-action='redo']");
    if (undoButton) undoButton.disabled = undoStack.length <= 1;
    if (redoButton) redoButton.disabled = redoStack.length === 0;
  }

  function restoreHistorySnapshot(snapshot) {
    const book = document.getElementById("book");
    if (!book || !snapshot) return;
    isRestoringHistory = true;
    book.innerHTML = snapshot;
    localStorage.setItem(storageKey, snapshot);
    clearSelection();
    rebindEditableDom();
    isRestoringHistory = false;
    updateHistoryButtons();
  }

  function undoEdit() {
    if (undoStack.length <= 1) return;
    const current = undoStack.pop();
    redoStack.push(current);
    restoreHistorySnapshot(undoStack.at(-1));
  }

  function redoEdit() {
    if (!redoStack.length) return;
    const next = redoStack.pop();
    undoStack.push(next);
    restoreHistorySnapshot(next);
  }

  function rebindEditableDom() {
    document.querySelectorAll(textSelector).forEach(node => {
      if (!node.textContent.trim()) return;
      node.dataset.editableText = "true";
      node.addEventListener("input", () => persistEdits());
    });
    document.querySelectorAll(priorityLayoutSelector).forEach(markLayoutTarget);
    document.querySelectorAll("#book .page, #book .page *").forEach(markLayoutTarget);
    bindLayoutTargets(document);
    setMode(mode);
  }

  function restoreEdits() {
    localStorage.removeItem(legacyStorageKey);
    const saved = localStorage.getItem(storageKey);
    const book = document.getElementById("book");
    if (saved && book) book.innerHTML = saved;
  }

  function cleanEditorRuntime(clone, removeScripts) {
    clone.querySelectorAll(".edit-toolbar, .edit-selection-box, input[type='file']").forEach(node => node.remove());
    if (removeScripts) clone.querySelectorAll("script").forEach(node => node.remove());
    clone.querySelectorAll("[contenteditable]").forEach(node => {
      node.removeAttribute("contenteditable");
      node.removeAttribute("spellcheck");
    });
    clone.querySelectorAll("[data-editable-text], [data-editable-image], [data-layout-target], [data-editor-bound], [data-edit-selected]").forEach(node => {
      node.removeAttribute("data-editable-text");
      node.removeAttribute("data-editable-image");
      node.removeAttribute("data-layout-target");
      node.removeAttribute("data-editor-bound");
      node.removeAttribute("data-edit-selected");
      node.removeAttribute("title");
    });
    if (removeScripts) {
      clone.querySelectorAll("[data-edit-hidden='true']").forEach(node => {
        node.style.display = "none";
      });
      clone.querySelectorAll("[data-edit-move-x], [data-edit-move-y], [data-edit-width], [data-edit-height], [data-edit-font-size], [data-edit-z-index], [data-edit-rotation], [data-edit-hidden], [data-embedded-image], [data-inserted-image], [data-crop-x], [data-crop-y], [data-crop-zoom]").forEach(node => {
        node.removeAttribute("data-edit-move-x");
        node.removeAttribute("data-edit-move-y");
        node.removeAttribute("data-edit-width");
        node.removeAttribute("data-edit-height");
        node.removeAttribute("data-edit-font-size");
        node.removeAttribute("data-edit-z-index");
        node.removeAttribute("data-edit-rotation");
        node.removeAttribute("data-edit-hidden");
        node.removeAttribute("data-embedded-image");
        node.removeAttribute("data-inserted-image");
        node.removeAttribute("data-crop-x");
        node.removeAttribute("data-crop-y");
        node.removeAttribute("data-crop-zoom");
      });
    }
    clone.querySelector("body")?.classList.remove("teacher-editable", "edit-preview", "layout-mode", "text-mode", "crop-mode");
  }

  function downloadHtml(clone, filename) {
    const html = `<!doctype html>\n${clone.outerHTML}\n`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    URL.revokeObjectURL(link.href);
    link.remove();
  }

  function saveEditableHtml() {
    const clone = document.documentElement.cloneNode(true);
    cleanEditorRuntime(clone, false);
    downloadHtml(clone, "review_book_teacher_editable.html");
  }

  function exportCleanHtml() {
    const clone = document.documentElement.cloneNode(true);
    cleanEditorRuntime(clone, true);
    downloadHtml(clone, "review_book_edited.html");
  }

  restoreEdits();
  setupInputs();
  setupSelectionBox();
  makeEditable();
  setupToolbar();
  initHistory();
})();
