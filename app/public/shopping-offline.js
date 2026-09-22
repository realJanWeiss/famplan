(() => {
  const prefix = "famplan-shopping:";
  let key;
  let snapshot;
  try {
    key = localStorage.getItem(prefix + "active");
    snapshot = key && JSON.parse(localStorage.getItem(key));
  } catch {}
  const status = document.getElementById("status");
  const picker = document.getElementById("lists");
  const items = document.getElementById("items");
  const save = () => {
    try {
      if (localStorage.getItem(prefix + "active") !== key || !localStorage.getItem(key)) {
        snapshot = null;
        return;
      }
      localStorage.setItem(key, JSON.stringify(snapshot));
    } catch {
      snapshot = null;
    }
  };
  const render = () => {
    items.replaceChildren();
    if (!snapshot) {
      status.textContent = "No saved list. Connect and open Shop first.";
      picker.hidden = true;
      return;
    }
    status.textContent = `Offline copy · ${snapshot.householdName}. Last downloaded ${new Date(snapshot.savedAt).toLocaleString()}. Your session has not been verified offline. Checks stay on this device until you reconnect with the same account and household.`;
    const list = snapshot.lists.find((l) => l.id === Number(picker.value)) || snapshot.lists[0];
    for (const item of list?.items || []) {
      const intent = snapshot.intents[item.id];
      const row = document.createElement("li");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = intent?.status === "pending" ? intent.checked : !!item.checked_at;
      check.setAttribute("aria-label", `Check ${item.product_name}`);
      check.addEventListener("change", () => {
        snapshot.intents[item.id] = {
          itemId: item.id,
          listId: list.id,
          checked: check.checked,
          revision: intent?.revision ?? item.revision,
          status: "pending",
        };
        save();
        render();
      });
      const copy = document.createElement("span");
      copy.textContent = `${item.product_name} · ${item.formatted_amount ?? `${item.quantity_value} ${item.unit_symbol}`}`;
      if (intent) {
        const pending = document.createElement("small");
        pending.textContent = intent.status === "pending" ? "Pending sync" : "Needs review online";
        copy.append(pending);
      }
      row.append(check, copy);
      items.append(row);
    }
  };
  for (const list of snapshot?.lists || []) {
    const option = document.createElement("option");
    option.value = list.id;
    option.textContent = list.name;
    picker.append(option);
  }
  if (snapshot?.selectedListId) picker.value = snapshot.selectedListId;
  picker.addEventListener("change", () => {
    snapshot.selectedListId = Number(picker.value);
    save();
    render();
  });
  document.getElementById("clear").addEventListener("click", () => {
    try {
      for (const k of Object.keys(localStorage))
        if (k.startsWith(prefix)) localStorage.removeItem(k);
    } catch {}
    snapshot = null;
    render();
  });
  window.addEventListener("storage", () => {
    try {
      snapshot =
        localStorage.getItem(prefix + "active") === key
          ? JSON.parse(localStorage.getItem(key) ?? "null")
          : null;
    } catch {
      snapshot = null;
    }
    render();
  });
  render();
})();
