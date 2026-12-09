(function() {
	// src/ui/dom.js
	var metadata = /* @__PURE__ */ new WeakMap();
	var svgNamespace = "http://www.w3.org/2000/svg";
	var svgTags = /* @__PURE__ */ new Set([
		"svg",
		"path",
		"circle",
		"rect",
		"line",
		"polyline",
		"polygon",
		"g",
		"ellipse"
	]);
	var lifecycleProps = /* @__PURE__ */ new Set([
		"key",
		"ref",
		"onMount",
		"onUpdate"
	]);
	var description = Symbol("view");
	var describing = false;
	function buildView(build) {
		const previous = describing;
		describing = true;
		try {
			return build();
		} finally {
			describing = previous;
		}
	}
	function memoView(component) {
		const views = /* @__PURE__ */ new Map();
		return (props) => {
			if (!describing || props.children?.length) return component(props);
			const entries = Object.entries(props).filter(([name]) => name !== "children");
			if (entries.some(([, value]) => value !== null && ["function", "object"].includes(typeof value))) return component(props);
			const cacheKey = JSON.stringify(entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
			if (views.has(cacheKey)) return views.get(cacheKey);
			const view = component(props);
			if (views.size === 128) views.delete(views.keys().next().value);
			views.set(cacheKey, view);
			return view;
		};
	}
	function describeChild(child) {
		if (child instanceof Node || child?.[description]) return child;
		const empty = child == null || typeof child === "boolean";
		return {
			[description]: true,
			nodeType: empty ? 8 : 3,
			nodeName: empty ? "#comment" : "#text",
			nodeValue: empty ? "" : String(child)
		};
	}
	function materialize(view) {
		if (!view[description]) return view;
		if (view.nodeType === 3) return document.createTextNode(view.nodeValue);
		if (view.nodeType === 8) return document.createComment(view.nodeValue);
		const node = svgTags.has(view.tag) ? document.createElementNS(svgNamespace, view.tag) : document.createElement(view.tag);
		metadata.set(node, {
			props: view.props,
			mounted: false,
			view
		});
		applyProps(node, {}, view.props);
		for (const child of view.childNodes) node.append(materialize(child));
		return node;
	}
	function Fragment({ children }) {
		if (describing) return children;
		const fragment = document.createDocumentFragment();
		appendChildren(fragment, children);
		return fragment;
	}
	function appendChildren(parent, children) {
		for (const child of children.flat(Infinity)) parent.append(child instanceof Node ? child : child == null || typeof child === "boolean" ? document.createComment("") : document.createTextNode(String(child)));
	}
	function element(tag, props = {}, ...children) {
		props ||= {};
		if (typeof tag === "function") return tag({
			...props,
			children
		});
		if (describing) return {
			[description]: true,
			tag,
			nodeType: 1,
			nodeName: svgTags.has(tag) ? tag : tag.toUpperCase(),
			props,
			childNodes: children.flat(Infinity).map(describeChild)
		};
		const node = svgTags.has(tag) ? document.createElementNS(svgNamespace, tag) : document.createElement(tag);
		metadata.set(node, {
			props,
			mounted: false
		});
		applyProps(node, {}, props);
		appendChildren(node, children);
		return node;
	}
	function applyProps(node, previous, next) {
		for (const name of /* @__PURE__ */ new Set([...Object.keys(previous), ...Object.keys(next)])) {
			if (lifecycleProps.has(name)) continue;
			const value = next[name];
			if (previous[name] === value) continue;
			if (/^on[A-Z]/.test(name)) {
				const event = name.slice(2).toLowerCase();
				const data = metadata.get(node);
				data.listeners ||= {};
				if (!value && data.listeners[name]) {
					node.removeEventListener(event, data.listeners[name]);
					delete data.listeners[name];
				} else if (value && !data.listeners[name]) {
					const listener = (event) => metadata.get(node).props[name]?.call(node, event);
					data.listeners[name] = listener;
					node.addEventListener(event, listener);
				}
			} else if (name === "style") {
				const before = previous.style || {}, after = value || {};
				for (const property of /* @__PURE__ */ new Set([...Object.keys(before), ...Object.keys(after)])) {
					if (before[property] === after[property]) continue;
					if (property.startsWith("--")) node.style.setProperty(property, after[property] ?? "");
					else node.style[property] = after[property] ?? "";
				}
			} else if (name === "className") node.setAttribute("class", value || "");
			else if ([
				"checked",
				"disabled",
				"hidden",
				"multiple",
				"readOnly"
			].includes(name)) {
				node[name] = !!value;
				node.toggleAttribute(name.toLowerCase(), !!value);
			} else if (name === "value" && node instanceof HTMLInputElement) {
				if (node.type !== "file" && node.value !== String(value ?? "")) node.value = value ?? "";
			} else {
				const attribute = name === "htmlFor" ? "for" : name === "tabIndex" ? "tabindex" : node.namespaceURI === svgNamespace && !["viewBox", "pathLength"].includes(name) ? name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`) : name;
				if (value == null || value === false && !name.startsWith("aria-")) node.removeAttribute(attribute);
				else node.setAttribute(attribute, String(value));
			}
		}
	}
	function invalidateView(node) {
		for (let current = node; current; current = current.parentNode) {
			const data = metadata.get(current);
			if (data) data.view = void 0;
		}
	}
	function updateProps(node, values) {
		const data = metadata.get(node);
		const next = {
			...data.props,
			...values
		};
		applyProps(node, data.props, next);
		data.props = next;
		invalidateView(node);
	}
	function updateText(node, value) {
		const text = String(value);
		if (node.nodeValue === text) return;
		node.nodeValue = text;
		invalidateView(node.parentNode);
	}
	function mount(node) {
		for (const child of node.childNodes) mount(child);
		const data = metadata.get(node);
		if (!data || data.mounted) return;
		data.mounted = true;
		if (data.props.ref) data.props.ref.current = node;
		data.cleanup = data.props.onMount?.(node);
	}
	function disposeDOM(node) {
		const data = metadata.get(node);
		if (data?.mounted) {
			data.mounted = false;
			data.cleanup?.();
			if (data.props.ref?.current === node) data.props.ref.current = null;
		}
		for (const child of node.childNodes) disposeDOM(child);
	}
	function key(node) {
		return node?.[description] ? node.props?.key : metadata.get(node)?.props.key;
	}
	function patch(current, next) {
		if (next[description] && metadata.get(current)?.view === next) return;
		if (current.nodeType !== next.nodeType || current.nodeName !== next.nodeName || key(current) !== key(next)) {
			disposeDOM(current);
			const replacement = materialize(next);
			current.replaceWith(replacement);
			mount(replacement);
			return;
		}
		if (current.nodeType === Node.TEXT_NODE || current.nodeType === Node.COMMENT_NODE) {
			if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
			return;
		}
		const previous = metadata.get(current) || {
			props: {},
			mounted: true
		};
		const props = next[description] ? next.props : metadata.get(next)?.props || {};
		applyProps(current, previous.props, props);
		previous.props = props;
		previous.view = next[description] ? next : void 0;
		metadata.set(current, previous);
		if (props.ref) props.ref.current = current;
		if (!props.onMount) {
			const children = [...next.childNodes];
			for (let index = 0; index < children.length; index++) {
				const child = children[index];
				let existing = current.childNodes[index];
				if (key(child) != null && key(existing) !== key(child)) {
					const match = [...current.childNodes].slice(index).find((node) => key(node) === key(child));
					if (match) {
						current.insertBefore(match, existing || null);
						existing = match;
					}
				}
				if (existing) patch(existing, child);
				else {
					const added = materialize(child);
					current.append(added);
					mount(added);
				}
			}
			while (current.childNodes.length > children.length) {
				const child = current.lastChild;
				disposeDOM(child);
				child.remove();
			}
		}
		props.onUpdate?.(current);
	}
	var activeDialog = null;
	var returnFocus = null;
	function focusDialog() {
		const dialog = [...document.querySelectorAll("[role=\"dialog\"]")].at(-1) || null;
		if (dialog === activeDialog) return;
		if (dialog) {
			if (!activeDialog) returnFocus = document.activeElement;
			(dialog.querySelector("button:not(:disabled), input:not(:disabled), select, a[href], [tabindex=\"0\"]") || dialog).focus();
		} else {
			if (returnFocus?.isConnected) returnFocus.focus();
			returnFocus = null;
		}
		activeDialog = dialog;
	}
	function updateDOM(root, view) {
		if (root.firstChild) patch(root.firstChild, view);
		else {
			const added = materialize(view);
			root.append(added);
			mount(added);
		}
		focusDialog();
	}
	// src/game/content.js
	var hero = (id, name, role, hp, damage, speed, range, attackTime, cost, cooldown, size, description) => ({
		id,
		name,
		role,
		hp,
		damage,
		speed,
		range,
		attackTime,
		cost,
		cooldown,
		size,
		description,
		armor: 0,
		asset: `assets/heroes/hero-${id}${["guardian", "druid"].includes(id) ? "-unlock" : ""}.webp`
	});
	var UNITS = {
		swordsman: hero("swordsman", "Prajurit", "Garis depan", 130, 16, 42, 24, 1.1, 20, 2.5, 28, "Pasukan murah yang menjaga garis depan. Panggil lebih dahulu untuk melindungi pemanah."),
		archer: hero("archer", "Pemanah", "Jarak jauh", 75, 13, 36, 115, 1.6, 35, 4, 27, "Menyerang dari belakang pasukan pelindung. Efektif melawan Beast yang bergerak cepat."),
		mage: {
			...hero("mage", "Penyihir", "Sihir area", 65, 26, 32, 95, 2, 50, 6, 28, "Sihir melewati armor dan mengenai musuh di dekat sasaran. Jawaban untuk penjaga batu."),
			magic: true,
			splash: 28
		},
		pony: hero("pony", "Ksatria", "Bantuan cepat", 210, 32, 78, 28, 1.3, 80, 8.5, 39, "Kavaleri cepat yang segera mencapai pertempuran. Lindungi dari kelompok musuh berat."),
		golem: {
			...hero("golem", "Golem", "Tank area", 520, 48, 22, 32, 2.2, 150, 14, 46, "Pelindung besar dengan pukulan area. Mahal dan lambat, tetapi mampu menahan serbuan."),
			splash: 35
		},
		guardian: {
			...hero("guardian", "Guardian", "Pertahanan fisik", 360, 12, 24, 24, 1.5, 100, 10, 37, "Mengurangi damage fisik 30%. Terbuka setelah kemenangan di Jembatan Batu."),
			armor: .3,
			unlock: 3
		},
		druid: {
			...hero("druid", "Druid", "Penyembuh", 90, 0, 30, 90, 3, 60, 7, 29, "Memulihkan 20 HP satu rekan terdekat setiap 3 detik. Tidak menyerang atau menyembuhkan benteng."),
			heal: 20,
			unlock: 6
		}
	};
	var enemy = (id, name, hp, damage, speed, range, attackTime, size, description) => ({
		id,
		name,
		hp,
		damage,
		speed,
		range,
		attackTime,
		size,
		description,
		role: "Musuh",
		cost: 0,
		cooldown: 0,
		armor: 0,
		asset: `assets/${["croc", "dragon"].includes(id) ? "bosses/boss" : "enemies/enemy"}-${id === "stone" ? "stone-guardian" : id}.webp`
	});
	var ENEMIES = {
		slime: enemy("slime", "Slime Hutan", 70, 8, 38, 20, 1.3, 24, "Lemah sendirian, berbahaya dalam kelompok. Gunakan serangan area."),
		beast: enemy("beast", "Beast Liar", 95, 14, 68, 22, 1.1, 28, "Mencapai benteng dengan cepat. Siapkan garis depan sebelum menyimpan mana."),
		stone: {
			...enemy("stone", "Penjaga Batu", 200, 12, 26, 22, 1.8, 32, "Armor menyerap 30% damage fisik. Sihir penyihir mengabaikan armor."),
			armor: .3
		},
		croc: {
			...enemy("croc", "Raja Rawa", 1300, 36, 24, 34, 2, 60, "Setiap 10 detik, bersiap selama 1 detik lalu menghantam area di depannya."),
			boss: true,
			splash: 45
		},
		dragon: {
			...enemy("dragon", "Naga Senja", 3e3, 52, 18, 65, 2.4, 78, "Napas api area disiapkan selama 1 detik. Jaga jarak dan pulihkan pasukan setelah serangan."),
			boss: true,
			magic: true,
			splash: 65
		}
	};
	var ACTORS = {
		...UNITS,
		...ENEMIES
	};
	var STARTER_DECK = [
		"swordsman",
		"archer",
		"mage",
		"pony",
		"golem"
	];
	var UNIT_IDS = Object.keys(UNITS);
	var names = [
		"Gerbang Perbatasan",
		"Jalur Hutan",
		"Jembatan Batu",
		"Reruntuhan Penjaga",
		"Benteng Rawa",
		"Lembah Pemulihan",
		"Jalur Pegunungan",
		"Gerbang Pengepungan",
		"Benteng Terakhir",
		"Takhta Naga"
	];
	var briefs = [
		"Pertahankan gerbang. Pimpin serangan pertama kerajaan.",
		"Beast bersembunyi di hutan. Lindungi pemanahmu.",
		"Rebut jembatan dari pasukan yang bergerak cepat.",
		"Penjaga berarmor bangkit di antara reruntuhan.",
		"Raja Rawa menunggu di balik tembok batu.",
		"Pertahankan pasukan sepanjang pertempuran.",
		"Seimbangkan pasukan cepat dan pelindung berat.",
		"Hadapi pengepungan dalam gelombang yang rapat.",
		"Semua taktikmu diuji di benteng terakhir.",
		"Kalahkan Naga Senja dan rebut kembali takhta."
	];
	var tips = [
		"Prajurit di depan, pemanah di belakang.",
		"Simpan mana untuk memperkuat garis depan.",
		"Guardian terbuka setelah kemenangan ini.",
		"Serangan sihir melewati armor penjaga batu.",
		"Gunakan pemulihan setelah hantaman boss.",
		"Druid terbuka setelah kemenangan ini.",
		"Golem menahan musuh; penyihir membersihkan kelompok.",
		"Jangan habiskan mana saat jeda wave.",
		"Sesuaikan deck sebelum memulai.",
		"Kalahkan boss dan hancurkan benteng untuk menang."
	];
	var topics = [
		"Persentase & alam",
		"Perbandingan & antariksa",
		"Kecepatan & geografi",
		"Geometri & fisika",
		"Pecahan & komputer",
		"Statistika & tubuh",
		"Pola bilangan & ekologi",
		"Waktu & sejarah",
		"Aljabar & sains",
		"Penalaran & wawasan"
	];
	var LEVELS = names.map((name, i) => {
		const count = i < 2 ? 3 : i < 6 ? 4 : 5;
		const waves = Array.from({ length: count }, (_, w) => {
			const pool = i === 0 ? ["slime"] : i < 3 ? ["slime", "beast"] : [
				"slime",
				"stone",
				"beast"
			];
			return {
				enemies: Array.from({ length: 5 + Math.floor(i / 2) + w }, (_, n) => pool[(n + w) % pool.length]),
				interval: Math.max(2.5, 5 - i * .12 - w * .08)
			};
		});
		const boss = i === 4 ? "croc" : i === 9 ? "dragon" : void 0;
		if (boss) waves.push({
			enemies: [
				boss,
				"stone",
				"slime",
				"beast"
			],
			interval: 3
		});
		return {
			id: i + 1,
			name,
			region: i < 3 ? "Perbatasan Hijau" : i < 6 ? "Reruntuhan Timur" : "Dataran Mahkota",
			brief: briefs[i],
			tip: tips[i],
			topic: topics[i],
			waves,
			boss,
			castleHP: 650 + i * 145,
			trackLength: 850 + i * 80
		};
	});
	var UPGRADE_COSTS = [
		75,
		125,
		200,
		300
	];
	var starCount = (ratio) => ratio >= .7 ? 3 : ratio >= .35 ? 2 : 1;
	var upgradeCap = (cleared) => cleared.includes(9) ? 5 : cleared.includes(6) ? 4 : cleared.includes(3) ? 3 : 2;
	var availableUnits = (cleared) => UNIT_IDS.filter((id) => !UNITS[id].unlock || cleared.includes(UNITS[id].unlock));
	var firstReward = (level) => 200 + 30 * (level - 1);
	var replayReward = (level) => 40 + 5 * (level - 1);
	// src/game/progress.js
	var SAVE_KEY = "warOfRealms.save.v1";
	var BACKUP_KEY = `${SAVE_KEY}.backup`;
	var freshSave = () => ({
		schemaVersion: 1,
		campaignVersion: "remake-1",
		gold: 0,
		cleared: [],
		stars: {},
		upgrades: Object.fromEntries([...UNIT_IDS, "castle"].map((id) => [id, 1])),
		deck: [...STARTER_DECK],
		settings: {
			music: true,
			sfx: true,
			reducedMotion: false,
			tutorialDone: false
		},
		claimedBattles: [],
		stats: {
			played: 0,
			won: 0,
			questions: 0,
			correct: 0
		}
	});
	var integer = (n, min, max) => Number.isInteger(n) && Number(n) >= min && Number(n) <= max;
	function validateSave(value) {
		if (!value || typeof value !== "object") throw new Error("File progres tidak valid.");
		const s = value;
		if (s.schemaVersion !== 1 || s.campaignVersion !== "remake-1") throw new Error("Versi progres tidak didukung. Data tidak diubah.");
		if (!integer(s.gold, 0, 1e8) || !Array.isArray(s.cleared) || s.cleared.some((n) => !integer(n, 1, 10)) || new Set(s.cleared).size !== s.cleared.length) throw new Error("Progres campaign tidak valid.");
		if (s.cleared.some((n) => n > 1 && !s.cleared.includes(n - 1))) throw new Error("Urutan campaign tidak valid.");
		const allowed = availableUnits(s.cleared);
		if (!Array.isArray(s.deck) || s.deck.length !== 5 || new Set(s.deck).size !== 5 || s.deck.some((id) => !allowed.includes(id))) throw new Error("Deck harus memiliki lima unit terbuka yang berbeda.");
		if (!s.upgrades || [...UNIT_IDS, "castle"].some((id) => !integer(s.upgrades[id], 1, upgradeCap(s.cleared)))) throw new Error("Tingkat upgrade tidak valid.");
		if (!s.stars || Object.entries(s.stars).some(([id, n]) => !integer(Number(id), 1, 10) || !integer(n, 1, 3) || !s.cleared.includes(Number(id)))) throw new Error("Data bintang tidak valid.");
		if (s.cleared.some((n) => !integer(s.stars[n], 1, 3))) throw new Error("Data kemenangan tidak lengkap.");
		if (!s.settings || [
			"music",
			"sfx",
			"reducedMotion",
			"tutorialDone"
		].some((key) => typeof s.settings[key] !== "boolean")) throw new Error("Pengaturan tidak valid.");
		if (!s.stats || [
			"played",
			"won",
			"questions",
			"correct"
		].some((key) => !integer(s.stats[key], 0, 1e8))) throw new Error("Statistik tidak valid.");
		if (!Array.isArray(s.claimedBattles) || s.claimedBattles.length > 1e4 || s.claimedBattles.some((id) => typeof id !== "string" || id.length > 100)) throw new Error("Riwayat battle tidak valid.");
		if (s.legacy) {
			if (!integer(s.legacy.maxLevel, 1, 10) || !s.legacy.stars || Object.entries(s.legacy.stars).some(([id, n]) => !integer(Number(id), 1, 10) || !integer(n, 0, 3))) throw new Error("Arsip lama tidak valid.");
		}
		return structuredClone(s);
	}
	function settleBattle(save, result) {
		const next = structuredClone(save);
		const reward = {
			base: 0,
			stars: 0,
			total: 0,
			first: false
		};
		if (save.claimedBattles.includes(result.id)) return {
			save: next,
			reward
		};
		if (!integer(result.level, 1, 10) || result.level > 1 && !save.cleared.includes(result.level - 1)) return {
			save: next,
			reward
		};
		next.claimedBattles = [...next.claimedBattles.slice(-9998), result.id];
		next.stats.played++;
		next.stats.questions += result.questions;
		next.stats.correct += result.correct;
		if (result.won) {
			next.stats.won++;
			reward.first = !save.cleared.includes(result.level);
			reward.base = reward.first ? firstReward(result.level) : replayReward(result.level);
			const old = save.stars[result.level] || 0;
			reward.stars = Math.max(0, result.stars - Math.max(1, old)) * 50;
			reward.total = reward.base + reward.stars;
			next.gold += reward.total;
			next.stars[result.level] = Math.max(old, result.stars);
			if (reward.first) next.cleared.push(result.level);
		}
		return {
			save: next,
			reward
		};
	}
	function buyUpgrade(save, id) {
		if (id !== "castle" && !availableUnits(save.cleared).includes(id)) return save;
		const level = save.upgrades[id];
		if (!level || level >= upgradeCap(save.cleared)) return save;
		const cost = UPGRADE_COSTS[level - 1];
		if (save.gold < cost) return save;
		return {
			...save,
			gold: save.gold - cost,
			upgrades: {
				...save.upgrades,
				[id]: level + 1
			}
		};
	}
	function resetUpgrades(save) {
		const refund = Object.values(save.upgrades).reduce((sum, level) => sum + UPGRADE_COSTS.slice(0, level - 1).reduce((a, b) => a + b, 0), 0);
		return {
			...save,
			gold: save.gold + refund,
			upgrades: freshSave().upgrades
		};
	}
	function archiveLegacy(value) {
		const legacy = value;
		if (!legacy || typeof legacy !== "object") throw new Error("Arsip lama tidak valid.");
		const rawMax = legacy.maxLevel ?? legacy.war_of_realms_unlocked_level ?? legacy.campaign?.maxUnlockedLevel ?? 1;
		const maxLevel = Number(rawMax);
		if (!integer(maxLevel, 1, 10)) throw new Error("Level arsip lama tidak valid.");
		let raw = legacy.stars ?? legacy.war_of_realms_stars ?? legacy.campaign?.bestStarsByLevel ?? {};
		if (typeof raw === "string") raw = JSON.parse(raw);
		if (!raw || typeof raw !== "object") throw new Error("Bintang arsip lama tidak valid.");
		const stars = {};
		for (const [key, count] of Object.entries(raw)) {
			if (!integer(Number(key), 1, 10) || !integer(count, 0, 3)) throw new Error("Bintang arsip lama tidak valid.");
			stars[key] = count;
		}
		return {
			maxLevel,
			stars
		};
	}
	var ProgressStore = class {
		storage;
		warning = "";
		pendingLegacy;
		blocked = false;
		constructor(storage) {
			this.storage = storage;
		}
		load() {
			try {
				const raw = this.storage.getItem(SAVE_KEY);
				if (raw) {
					const parsed = JSON.parse(raw);
					if (parsed.schemaVersion !== 1 || parsed.campaignVersion !== "remake-1") {
						if (parsed.schemaVersion === 1 && parsed.campaign) {
							this.pendingLegacy = archiveLegacy(parsed);
							return freshSave();
						}
						this.blocked = true;
						this.warning = "Save berasal dari versi lain. Sesi berjalan tanpa menimpa data. Ekspor data asli sebelum reset.";
						return freshSave();
					}
					return validateSave(parsed);
				}
				const maxLevel = this.storage.getItem("war_of_realms_unlocked_level");
				if (maxLevel) this.pendingLegacy = archiveLegacy({
					maxLevel,
					stars: this.storage.getItem("war_of_realms_stars") || "{}"
				});
			} catch {
				try {
					const backup = this.storage.getItem(BACKUP_KEY);
					if (backup) {
						const save = validateSave(JSON.parse(backup));
						this.warning = "Progres dipulihkan dari cadangan terakhir.";
						return save;
					}
				} catch {}
				this.blocked = true;
				this.warning = "Progres tidak dapat dibaca. Sesi sementara aktif; impor cadangan atau reset melalui Pengaturan.";
			}
			return freshSave();
		}
		write(save) {
			if (this.blocked) return false;
			try {
				const text = JSON.stringify(validateSave(save));
				const old = this.storage.getItem(SAVE_KEY);
				if (old) try {
					validateSave(JSON.parse(old));
					this.storage.setItem(BACKUP_KEY, old);
				} catch {}
				this.storage.setItem(SAVE_KEY, text);
				if (this.storage.getItem("warOfRealms.save.v1") !== text) throw new Error("Save verification failed");
				this.warning = "";
				return true;
			} catch {
				this.warning = "Penyimpanan tidak tersedia. Progres hanya bertahan selama sesi ini; ekspor cadangan sebelum keluar.";
				return false;
			}
		}
		original() {
			try {
				return this.storage.getItem("warOfRealms.save.v1") || "{}";
			} catch {
				return "{}";
			}
		}
		reset() {
			try {
				this.storage.removeItem(SAVE_KEY);
				this.storage.removeItem(BACKUP_KEY);
				this.blocked = false;
				this.pendingLegacy = void 0;
			} catch {
				this.warning = "Storage tidak dapat direset. Sesi tetap berjalan di memori.";
			}
		}
	};
	// src/game/music.js
	var CHORDS = [
		[
			62,
			65,
			69
		],
		[
			58,
			62,
			65
		],
		[
			60,
			65,
			69
		],
		[
			60,
			64,
			67
		],
		[
			62,
			65,
			69
		],
		[
			58,
			62,
			65
		],
		[
			59,
			62,
			67
		],
		[
			62,
			65,
			69
		]
	];
	var ROOTS = [
		50,
		46,
		53,
		48,
		50,
		46,
		43,
		50
	];
	var LOBBY_MELODY = [
		74,
		null,
		77,
		76,
		74,
		69,
		72,
		null,
		70,
		null,
		74,
		72,
		70,
		65,
		69,
		null,
		72,
		null,
		77,
		76,
		74,
		72,
		69,
		null,
		67,
		null,
		72,
		71,
		69,
		67,
		64,
		null,
		74,
		76,
		77,
		null,
		81,
		79,
		77,
		74,
		70,
		72,
		74,
		null,
		77,
		74,
		72,
		70,
		71,
		null,
		74,
		76,
		79,
		76,
		74,
		71,
		74,
		null,
		77,
		76,
		74,
		69,
		62,
		null
	];
	var BATTLE_MELODY = [
		74,
		74,
		77,
		76,
		74,
		null,
		72,
		69,
		70,
		70,
		74,
		72,
		70,
		null,
		69,
		65,
		72,
		74,
		77,
		79,
		77,
		76,
		74,
		null,
		72,
		71,
		69,
		67,
		64,
		67,
		69,
		null,
		74,
		77,
		81,
		79,
		77,
		76,
		74,
		72,
		70,
		74,
		77,
		79,
		77,
		74,
		72,
		70,
		71,
		74,
		79,
		77,
		76,
		74,
		71,
		null,
		74,
		77,
		76,
		74,
		69,
		72,
		74,
		null
	];
	var BOSS_MELODY = [
		[
			74,
			69,
			75,
			74,
			77,
			75,
			73,
			69
		],
		[
			70,
			65,
			71,
			70,
			74,
			71,
			69,
			65
		],
		[
			71,
			66,
			72,
			71,
			79,
			77,
			75,
			71
		],
		[
			73,
			68,
			74,
			73,
			80,
			79,
			77,
			73
		],
		[
			74,
			77,
			81,
			82,
			81,
			77,
			75,
			73
		],
		[
			70,
			74,
			77,
			79,
			77,
			74,
			71,
			70
		],
		[
			67,
			71,
			74,
			77,
			76,
			74,
			71,
			69
		],
		[
			73,
			76,
			80,
			81,
			80,
			76,
			73,
			null
		]
	].flat();
	var VICTORY_MELODY = [
		[
			74,
			78,
			81,
			null,
			81,
			78,
			76,
			74
		],
		[
			79,
			83,
			81,
			79,
			78,
			76,
			74,
			null
		],
		[
			81,
			81,
			85,
			83,
			81,
			78,
			76,
			73
		],
		[
			74,
			null,
			78,
			81,
			86,
			81,
			78,
			null
		],
		[
			78,
			81,
			85,
			81,
			78,
			76,
			74,
			null
		],
		[
			79,
			83,
			86,
			83,
			81,
			79,
			78,
			null
		],
		[
			81,
			85,
			83,
			81,
			78,
			76,
			73,
			null
		],
		[
			74,
			78,
			81,
			null,
			78,
			76,
			74,
			null
		]
	].flat();
	var DEFEAT_MELODY = [
		[
			69,
			null,
			67,
			null,
			65,
			null,
			62,
			null
		],
		[
			65,
			null,
			62,
			null,
			60,
			null,
			58,
			null
		],
		[
			67,
			null,
			65,
			null,
			62,
			null,
			58,
			null
		],
		[
			64,
			null,
			61,
			null,
			57,
			null,
			null,
			null
		],
		[
			65,
			null,
			64,
			null,
			62,
			null,
			57,
			null
		],
		[
			62,
			null,
			60,
			null,
			58,
			null,
			53,
			null
		],
		[
			64,
			null,
			61,
			null,
			60,
			null,
			57,
			null
		],
		[
			62,
			null,
			null,
			null,
			57,
			null,
			62,
			null
		]
	].flat();
	var BOSS_CHORDS = [
		[
			50,
			53,
			57
		],
		[
			46,
			50,
			53
		],
		[
			47,
			50,
			55
		],
		[
			49,
			53,
			56
		],
		[
			50,
			53,
			57
		],
		[
			46,
			50,
			53
		],
		[
			43,
			47,
			50
		],
		[
			49,
			53,
			56
		]
	];
	var VICTORY_CHORDS = [
		[
			62,
			66,
			69
		],
		[
			67,
			71,
			74
		],
		[
			69,
			73,
			76
		],
		[
			62,
			66,
			69
		],
		[
			66,
			69,
			73
		],
		[
			67,
			71,
			74
		],
		[
			69,
			73,
			76
		],
		[
			62,
			66,
			69
		]
	];
	var DEFEAT_CHORDS = [
		[
			62,
			65,
			69
		],
		[
			58,
			62,
			65
		],
		[
			55,
			58,
			62
		],
		[
			57,
			61,
			64
		],
		[
			62,
			65,
			69
		],
		[
			58,
			62,
			65
		],
		[
			57,
			61,
			64
		],
		[
			62,
			65,
			69
		]
	];
	var MUSIC_SCORES = {
		lobby: {
			tempo: 82,
			steps: 64,
			gain: .34
		},
		battle: {
			tempo: 112,
			steps: 64,
			gain: .32
		},
		boss: {
			tempo: 144,
			steps: 64,
			gain: .52,
			restartOnEntry: true
		},
		victory: {
			tempo: 100,
			steps: 64,
			gain: .32,
			restartOnEntry: true
		},
		defeat: {
			tempo: 64,
			steps: 64,
			gain: .3,
			restartOnEntry: true
		}
	};
	function musicStep(scene, step) {
		const score = MUSIC_SCORES[scene], i = (step % score.steps + score.steps) % score.steps;
		const bar = Math.floor(i / 8), beat = i % 8, chord = CHORDS[bar], notes = [];
		const add = (instrument, midi, duration, volume, pan = 0) => notes.push({
			instrument,
			midi,
			duration,
			volume,
			pan
		});
		const eighth = 30 / score.tempo;
		if (scene === "boss") {
			const chord = BOSS_CHORDS[bar], melody = BOSS_MELODY[i];
			if (melody !== null) add("horn", melody, eighth * .94, .12, -.1);
			add("pluck", chord[beat % 3] + 12, .23, .07, .18);
			if (beat % 2 === 0) add("bass", [
				38,
				34,
				35,
				33,
				38,
				34,
				31,
				33
			][bar], .3, .09);
			if ([
				0,
				3,
				4,
				6
			].includes(beat)) add("kick", 0, .17, .1);
			if (beat === 2 || beat === 6) add("snare", 0, .14, .06, -.08);
			if (beat % 2 === 1) add("hat", 0, .045, .025, .2);
			if (beat === 7) add("tom", 0, .2, .08);
			if (beat === 0) for (const note of chord.slice(1)) add("pad", note, 1.2, .022);
			return notes;
		}
		if (scene === "victory" || scene === "defeat") {
			const won = scene === "victory", chord = (won ? VICTORY_CHORDS : DEFEAT_CHORDS)[bar], melody = (won ? VICTORY_MELODY : DEFEAT_MELODY)[i];
			if (melody !== null) add(won ? "horn" : "flute", melody, eighth * .94, .105, -.1);
			if (won && beat % 2 === 0 || !won && (beat === 0 || beat === 4)) add("pluck", chord[beat % 3], won ? .5 : .9, won ? .075 : .05, .2);
			if (beat === 0 || beat === 4) add("bass", chord[0] - 12, won ? 1 : 1.6, .065);
			if (beat === 0) for (const note of chord) add("pad", note - 12, 2.4, won ? .024 : .028);
			if (won && (beat === 0 || beat === 4)) add("kick", 0, .17, .075);
			if (won && (beat === 2 || beat === 6)) add("snare", 0, .14, .028, -.08);
			return notes;
		}
		const melody = (scene === "lobby" ? LOBBY_MELODY : BATTLE_MELODY)[i];
		if (melody !== null) add("flute", melody, eighth * .92, scene === "lobby" ? .115 : .105, -.12);
		if (scene === "lobby") {
			if ([
				0,
				2,
				3,
				5,
				6
			].includes(beat)) add("pluck", chord[beat % 3], .6, .075, .2);
			if (beat === 0 || beat === 4) add("bass", ROOTS[bar], 1.15, .065);
			if (beat === 0) for (const note of chord) add("pad", note - 12, 2.4, .024);
		} else {
			if (beat % 2 === 1) add("pluck", chord[beat % 3], .36, .07, .2);
			if (beat % 2 === 0) add("bass", ROOTS[bar] - 12, .42, .085);
			if (beat === 0 || beat === 4 || beat === 6) add("kick", 0, .17, beat === 6 ? .065 : .1);
			if (beat === 2 || beat === 6) add("snare", 0, .14, .05, -.08);
			if (beat % 2 === 1) add("hat", 0, .045, .024, .2);
		}
		return notes;
	}
	function musicNoise(ctx) {
		const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .18), ctx.sampleRate), samples = buffer.getChannelData(0);
		let seed = 3079;
		for (let i = 0; i < samples.length; i++) {
			seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
			samples[i] = seed / 4294967296 * 2 - 1;
		}
		return buffer;
	}
	function scheduleMusicNote(ctx, destination, note, time, noise, onEnded = () => {}) {
		const percussive = note.instrument === "snare" || note.instrument === "hat";
		const source = percussive ? ctx.createBufferSource() : ctx.createOscillator();
		const gain = ctx.createGain(), nodes = [source, gain];
		let tail = source;
		if (percussive) {
			source.buffer = noise;
			const filter = ctx.createBiquadFilter();
			filter.type = "highpass";
			filter.frequency.value = note.instrument === "hat" ? 4200 : 1200;
			source.connect(filter);
			tail = filter;
			nodes.push(filter);
		} else {
			source.type = note.instrument === "pluck" || note.instrument === "bass" || note.instrument === "horn" ? "triangle" : "sine";
			source.frequency.setValueAtTime(note.instrument === "kick" ? 125 : note.instrument === "tom" ? 180 : 440 * 2 ** ((note.midi - 69) / 12), time);
			if (note.instrument === "kick") source.frequency.exponentialRampToValueAtTime(46, time + .14);
			if (note.instrument === "tom") source.frequency.exponentialRampToValueAtTime(75, time + .16);
		}
		tail.connect(gain);
		if (ctx.createStereoPanner && note.pan) {
			const pan = ctx.createStereoPanner();
			pan.pan.value = note.pan;
			gain.connect(pan);
			pan.connect(destination);
			nodes.push(pan);
		} else gain.connect(destination);
		const attack = note.instrument === "pad" ? .18 : note.instrument === "flute" || note.instrument === "horn" ? .025 : .008;
		gain.gain.setValueAtTime(0, time);
		gain.gain.linearRampToValueAtTime(note.volume, time + attack);
		if ([
			"flute",
			"horn",
			"pad"
		].includes(note.instrument)) gain.gain.linearRampToValueAtTime(note.volume * .78, time + note.duration * .62);
		gain.gain.exponentialRampToValueAtTime(1e-5, time + note.duration);
		const voice = {
			source,
			nodes
		};
		source.onended = () => {
			for (const node of nodes) node.disconnect();
			onEnded(voice);
		};
		source.start(time);
		source.stop(time + note.duration + .015);
		return voice;
	}
	function fadeMusic(gain, target, now, duration) {
		if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
		else {
			gain.cancelScheduledValues(now);
			gain.setValueAtTime(gain.value, now);
		}
		gain.linearRampToValueAtTime(target, now + duration);
	}
	// src/game/audio.js
	var AudioManager = class {
		ctx;
		interval;
		scene = "lobby";
		ducked = false;
		musicLayer;
		fadingMusic;
		musicBuffer;
		musicPositions = Object.fromEntries(Object.keys(MUSIC_SCORES).map((scene) => [scene, 0]));
		settings = {
			music: true,
			sfx: true,
			reducedMotion: false,
			tutorialDone: false
		};
		lastHit = 0;
		lastExplosion = -Infinity;
		lastHeal = -Infinity;
		lastReward = {
			mana: -Infinity,
			repair: -Infinity
		};
		explosionNoise;
		constructor() {
			this.visibility = () => {
				if (document.hidden) this.stopMusic(.06);
				else if (this.ctx) this.unlock();
			};
			if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.visibility);
		}
		unlock() {
			try {
				this.ctx ??= new AudioContext();
				this.ctx.resume().then(() => this.syncMusic()).catch(() => {});
				this.syncMusic();
			} catch {}
		}
		configure(settings) {
			this.settings = settings;
			this.syncMusic();
		}
		setScene(scene) {
			if (this.scene === scene) return;
			this.scene = scene;
			if (scene !== "battle" && scene !== "boss") this.ducked = false;
			if (MUSIC_SCORES[scene].restartOnEntry) this.musicPositions[scene] = 0;
			this.syncMusic();
		}
		setDucked(ducked) {
			if (this.ducked === ducked) return;
			this.ducked = ducked;
			if (this.musicLayer) fadeMusic(this.musicLayer.gain.gain, this.musicVolume(), this.ctx.currentTime, .16);
		}
		musicVolume() {
			return MUSIC_SCORES[this.scene].gain * (this.ducked ? .32 : 1);
		}
		syncMusic() {
			if (!this.ctx || this.ctx.state !== "running") return;
			if (!this.settings.music || typeof document !== "undefined" && document.hidden) {
				this.stopMusic(.15);
				return;
			}
			if (this.musicLayer?.scene === this.scene) return;
			this.stopMusic(.45);
			this.musicBuffer ??= musicNoise(this.ctx);
			const layer = {
				scene: this.scene,
				step: this.musicPositions[this.scene],
				nextTime: this.ctx.currentTime + .03,
				gain: this.ctx.createGain(),
				voices: /* @__PURE__ */ new Set(),
				stopped: false
			};
			layer.gain.gain.setValueAtTime(0, this.ctx.currentTime);
			layer.gain.connect(this.ctx.destination);
			this.musicLayer = layer;
			fadeMusic(layer.gain.gain, this.musicVolume(), this.ctx.currentTime, .45);
			this.scheduleMusic();
			this.interval = setInterval(() => this.scheduleMusic(), 40);
		}
		scheduleMusic() {
			const layer = this.musicLayer, ctx = this.ctx;
			if (!layer || layer.stopped || ctx?.state !== "running") return;
			if (layer.nextTime < ctx.currentTime - .1) layer.nextTime = ctx.currentTime + .02;
			while (layer.nextTime < ctx.currentTime + .16) {
				for (const note of musicStep(layer.scene, layer.step)) {
					const voice = scheduleMusicNote(ctx, layer.gain, note, layer.nextTime, this.musicBuffer, (ended) => {
						layer.voices.delete(ended);
						if (layer.stopped && !layer.voices.size) {
							layer.gain.disconnect();
							if (this.fadingMusic === layer) this.fadingMusic = void 0;
						}
					});
					layer.voices.add(voice);
				}
				layer.nextTime += 30 / MUSIC_SCORES[layer.scene].tempo;
				layer.step = (layer.step + 1) % MUSIC_SCORES[layer.scene].steps;
			}
		}
		stopLayer(layer, duration) {
			if (!layer || !this.ctx) return;
			layer.stopped = true;
			fadeMusic(layer.gain.gain, 0, this.ctx.currentTime, duration);
			for (const voice of layer.voices) try {
				voice.source.stop(this.ctx.currentTime + duration + .01);
			} catch {}
			if (!layer.voices.size) layer.gain.disconnect();
		}
		stopMusic(duration = .15) {
			if (this.interval) {
				clearInterval(this.interval);
				this.interval = void 0;
			}
			if (!this.musicLayer) return;
			this.stopLayer(this.fadingMusic, 0);
			const layer = this.musicLayer;
			this.musicPositions[layer.scene] = layer.step;
			this.musicLayer = void 0;
			this.fadingMusic = layer;
			this.stopLayer(layer, duration);
		}
		tone(frequency, duration, volume, type) {
			if (!this.ctx || this.ctx.state !== "running") return;
			const osc = this.ctx.createOscillator(), gain = this.ctx.createGain(), now = this.ctx.currentTime;
			osc.type = type;
			osc.frequency.value = frequency;
			gain.gain.setValueAtTime(0, now);
			gain.gain.linearRampToValueAtTime(volume, now + .025);
			gain.gain.exponentialRampToValueAtTime(1e-4, now + duration);
			osc.connect(gain);
			gain.connect(this.ctx.destination);
			osc.start();
			osc.stop(now + duration);
			osc.onended = () => {
				osc.disconnect();
				gain.disconnect();
			};
		}
		play(sound) {
			if (!this.settings.sfx) return;
			if (sound === "explosion") {
				this.explosion();
				return;
			}
			if (sound === "heal") {
				this.healing();
				return;
			}
			if (sound === "mana" || sound === "repair") {
				this.quizReward(sound);
				return;
			}
			if (sound === "hit") {
				const now = performance.now();
				if (now - this.lastHit < 120) return;
				this.lastHit = now;
			}
			this.tone({
				summon: 330,
				hit: 440,
				correct: 660,
				wrong: 165,
				fire: 220,
				win: 784,
				lose: 147
			}[sound] || 330, sound === "win" ? 1 : .18, .16, sound === "hit" || sound === "fire" ? "triangle" : "sine");
		}
		healing() {
			const ctx = this.ctx;
			if (!ctx || ctx.state !== "running") return;
			const now = ctx.currentTime;
			if (now - this.lastHeal < .14) return;
			this.lastHeal = now;
			[
				392,
				523.25,
				659.25
			].forEach((frequency, index) => {
				const start = now + index * .06, duration = .3 + index * .06;
				const osc = ctx.createOscillator(), gain = ctx.createGain();
				osc.type = index === 2 ? "sine" : "triangle";
				osc.frequency.setValueAtTime(frequency, start);
				gain.gain.setValueAtTime(0, start);
				gain.gain.linearRampToValueAtTime([
					.16,
					.12,
					.08
				][index], start + .008);
				gain.gain.exponentialRampToValueAtTime(1e-4, start + duration);
				osc.connect(gain);
				gain.connect(ctx.destination);
				osc.start(start);
				osc.stop(start + duration);
				osc.onended = () => {
					osc.disconnect();
					gain.disconnect();
				};
			});
		}
		quizReward(kind) {
			const ctx = this.ctx;
			if (!ctx || ctx.state !== "running") return;
			const now = ctx.currentTime;
			if (now - this.lastReward[kind] < .12) return;
			this.lastReward[kind] = now;
			(kind === "mana" ? [
				659.25,
				987.77,
				1318.51
			] : [
				360,
				300,
				659.25
			]).forEach((frequency, index) => {
				const start = now + index * (kind === "mana" ? .045 : .08);
				const duration = kind === "repair" && index < 2 ? .13 : .28;
				const osc = ctx.createOscillator(), gain = ctx.createGain();
				osc.type = kind === "repair" && index < 2 ? "triangle" : "sine";
				osc.frequency.setValueAtTime(frequency, start);
				if (kind === "repair" && index < 2) osc.frequency.exponentialRampToValueAtTime(frequency * .6, start + .1);
				gain.gain.setValueAtTime(0, start);
				gain.gain.linearRampToValueAtTime([
					.16,
					.12,
					.1
				][index], start + .008);
				gain.gain.exponentialRampToValueAtTime(1e-4, start + duration);
				osc.connect(gain);
				gain.connect(ctx.destination);
				osc.start(start);
				osc.stop(start + duration);
				osc.onended = () => {
					osc.disconnect();
					gain.disconnect();
				};
			});
		}
		explosion() {
			const ctx = this.ctx;
			if (!ctx || ctx.state !== "running") return;
			const now = ctx.currentTime;
			if (now - this.lastExplosion < .12) return;
			this.lastExplosion = now;
			if (!this.explosionNoise) {
				this.explosionNoise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .34), ctx.sampleRate);
				const samples = this.explosionNoise.getChannelData(0);
				let seed = 7391;
				for (let i = 0; i < samples.length; i++) {
					seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
					samples[i] = seed / 4294967296 * 2 - 1;
				}
			}
			const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), noiseGain = ctx.createGain();
			noise.buffer = this.explosionNoise;
			filter.type = "bandpass";
			filter.frequency.setValueAtTime(1100, now);
			filter.frequency.exponentialRampToValueAtTime(300, now + .3);
			filter.Q.value = .6;
			noiseGain.gain.setValueAtTime(0, now);
			noiseGain.gain.linearRampToValueAtTime(.22, now + .008);
			noiseGain.gain.exponentialRampToValueAtTime(1e-4, now + .32);
			noise.connect(filter);
			filter.connect(noiseGain);
			noiseGain.connect(ctx.destination);
			noise.start(now);
			noise.stop(now + .34);
			noise.onended = () => {
				noise.disconnect();
				filter.disconnect();
				noiseGain.disconnect();
			};
			const body = ctx.createOscillator(), bodyGain = ctx.createGain();
			body.type = "triangle";
			body.frequency.setValueAtTime(170, now);
			body.frequency.exponentialRampToValueAtTime(48, now + .28);
			bodyGain.gain.setValueAtTime(0, now);
			bodyGain.gain.linearRampToValueAtTime(.2, now + .006);
			bodyGain.gain.exponentialRampToValueAtTime(1e-4, now + .3);
			body.connect(bodyGain);
			bodyGain.connect(ctx.destination);
			body.start(now);
			body.stop(now + .32);
			body.onended = () => {
				body.disconnect();
				bodyGain.disconnect();
			};
		}
		dispose() {
			this.stopMusic(0);
			this.stopLayer(this.fadingMusic, 0);
			if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.visibility);
			this.ctx?.close().catch(() => {});
			this.ctx = void 0;
			this.explosionNoise = void 0;
			this.musicBuffer = void 0;
			this.fadingMusic = void 0;
			this.lastExplosion = -Infinity;
			this.lastHeal = -Infinity;
			this.lastReward = {
				mana: -Infinity,
				repair: -Infinity
			};
		}
	};
	// src/paths.js
	var isPortableHTML = !!globalThis.__WOR_HTML__;
	function assetURL(path) {
		if (!isPortableHTML) return path;
		return globalThis.__WOR_HTML__.images[path] || new URL(path, document.baseURI).href;
	}
	// src/game/sprite-atlas.js
	var ATLAS_LAYOUTS = {
		...Object.fromEntries(Object.values(ACTORS).map((actor) => [actor.asset, {
			columns: 3,
			rows: 2,
			count: 6
		}])),
		"assets/royal-ui/portraits.webp": {
			columns: 3,
			rows: 3,
			count: 7
		},
		...Object.fromEntries([
			"effect-fire-rain",
			"effect-heal",
			"effect-hit",
			"effect-poof",
			"projectile-arrow",
			"projectile-magic"
		].map((name) => [`assets/vfx/${name}.webp`, {
			columns: 1,
			rows: 1,
			count: 1
		}]))
	};
	function gridFrames(pixels, width, height, { columns, rows, count }) {
		if (![
			width,
			height,
			columns,
			rows,
			count
		].every((n) => Number.isInteger(n) && n > 0) || count > columns * rows || pixels.length !== width * height * 4) throw new Error("Ukuran atlas sprite tidak valid");
		return Array.from({ length: count }, (_, index) => {
			const col = index % columns, row = Math.floor(index / columns);
			const left = Math.round(col * width / columns), right = Math.round((col + 1) * width / columns);
			const top = Math.round(row * height / rows), bottom = Math.round((row + 1) * height / rows);
			let x0 = right, y0 = bottom, x1 = left - 1, y1 = top - 1;
			for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
				if (pixels[(y * width + x) * 4 + 3] <= 180) continue;
				x0 = Math.min(x0, x);
				x1 = Math.max(x1, x);
				y0 = Math.min(y0, y);
				y1 = Math.max(y1, y);
			}
			if (x1 < x0 || y1 < y0) throw new Error(`Pose sprite ${index + 1} kosong`);
			return {
				x: x0,
				y: y0,
				width: x1 - x0 + 1,
				height: y1 - y0 + 1,
				pivotX: (left + right) / 2 - x0
			};
		});
	}
	// src/game/locomotion.js
	var cycle$1 = (value) => (value % 1 + 1) % 1;
	var ease = (value) => value ** 3 * (10 + value * (-15 + 6 * value));
	function gaitProfile(kind) {
		if (kind === "slime") return {
			type: "slime",
			stride: 24,
			hip: 1,
			limbs: 0
		};
		if (kind === "pony") return {
			type: "quadruped",
			stride: 42,
			stance: .35,
			hip: .79,
			limbs: 4
		};
		if (kind === "beast") return {
			type: "quadruped",
			stride: 30,
			stance: .35,
			hip: .73,
			limbs: 4
		};
		if (kind === "dragon") return {
			type: "quadruped",
			stride: 28,
			hip: .81,
			limbs: 4
		};
		if (kind === "croc") return {
			type: "quadruped",
			stride: 28,
			hip: .8,
			limbs: 4
		};
		if (kind === "druid" || kind === "mage") return {
			type: "robe",
			stride: 16,
			hip: .8,
			limbs: 2
		};
		if (kind === "golem" || kind === "stone") return {
			type: "heavy",
			stride: kind === "golem" ? 30 : 20,
			hip: .73,
			limbs: 2
		};
		return {
			type: "biped",
			stride: 18,
			hip: .73,
			limbs: 2
		};
	}
	function footfall(phase, stance = .6) {
		const p = cycle$1(phase);
		if (p < stance) return {
			x: 1 - 2 * p / stance,
			lift: 0
		};
		const swing = (p - stance) / (1 - stance);
		const release = -2 * (1 - stance) / stance;
		const roll = (t) => t * (1 + 6 * t) * (1 - t) ** 6;
		return {
			x: -1 + 2 * ease(swing) + release * (roll(swing) - roll(1 - swing)),
			lift: (4 * swing * (1 - swing)) ** 3
		};
	}
	function gaitPose(kind, progress, weight, reducedMotion, scale = 1) {
		const profile = gaitProfile(kind);
		const phase = cycle$1(progress);
		return {
			...profile,
			stride: profile.stride * scale,
			stance: profile.stance ?? .6,
			phase,
			weight,
			reducedMotion,
			feet: Array.from({ length: profile.limbs }, (_, index) => footfall(phase + (profile.limbs === 4 ? [
				0,
				.5,
				.5,
				0
			][index] : index * .5), profile.stance ?? .6))
		};
	}
	function drawGait(ctx, sprite, frame, scale, gait, motion) {
		const width = frame.width * scale;
		const height = frame.height * scale;
		const left = -(frame.pivotX ?? frame.width / 2) * scale;
		const hip = Math.round(frame.height * gait.hip);
		const legHeight = frame.height - hip;
		const amplitude = gait.stride * gait.stance * gait.weight;
		for (let limb = 0; limb < gait.limbs; limb++) {
			const x0 = Math.round(frame.width * limb / gait.limbs);
			const x1 = Math.round(frame.width * (limb + 1) / gait.limbs);
			const foot = gait.feet[limb];
			const lift = foot.lift * height * (gait.reducedMotion ? .025 : .055) * gait.weight;
			for (let band = 0; band < 4; band++) {
				const t0 = band / 4, t1 = (band + 1) / 4;
				const y0 = Math.round(legHeight * t0), y1 = Math.round(legHeight * t1);
				if (y1 === y0) continue;
				const bend = (t) => foot.x * amplitude * t + foot.lift * amplitude * .3 * Math.sin(Math.PI * t);
				const dx0 = bend(t0), dx1 = bend(t1);
				const dy0 = (-lift - motion.offsetY) * t0, dy1 = (-lift - motion.offsetY) * t1;
				const sourceHeight = (y1 - y0) * scale;
				ctx.save();
				ctx.translate(left + x0 * scale + dx0, -height + (hip + y0) * scale + dy0);
				ctx.transform(1, 0, (dx1 - dx0) / sourceHeight, 1 + (dy1 - dy0) / sourceHeight, 0, 0);
				ctx.drawImage(sprite.image, frame.x + x0, frame.y + hip + y0, x1 - x0, y1 - y0, 0, 0, (x1 - x0) * scale, sourceHeight + .2);
				ctx.restore();
			}
		}
		ctx.drawImage(sprite.image, frame.x, frame.y, frame.width, hip + 1, left, -height, width, (hip + 1) * scale);
	}
	// src/game/sprite-mix.js
	var surfaces = /* @__PURE__ */ new Map();
	function mixingSurface(width, height) {
		const w = Math.ceil(width / 64) * 64, h = Math.ceil(height / 64) * 64;
		const key = `${w}:${h}`;
		let pair = surfaces.get(key);
		if (pair) {
			surfaces.delete(key);
			surfaces.set(key, pair);
			return pair;
		}
		if (surfaces.size === 8) {
			const oldest = surfaces.keys().next().value;
			const previous = surfaces.get(oldest);
			previous.surface.width = previous.layerSurface.width = 0;
			surfaces.delete(oldest);
		}
		const surface = document.createElement("canvas"), layerSurface = document.createElement("canvas");
		surface.width = layerSurface.width = w;
		surface.height = layerSurface.height = h;
		pair = {
			surface,
			layerSurface,
			context: surface.getContext("2d"),
			layerContext: layerSurface.getContext("2d")
		};
		surfaces.set(key, pair);
		return pair;
	}
	function drawMixedFrames(ctx, sprite, layers, scale, motion, draw) {
		if (layers.length === 1) {
			draw(ctx, layers[0].frame, layers[0].gait, motion);
			return;
		}
		const frames = layers.map((layer) => sprite.frames[layer.frame]);
		const left = Math.min(...frames.map((f) => -(f.renderPivotX ?? f.pivotX ?? f.width / 2) * scale)) - 3;
		const right = Math.max(...frames.map((f) => (f.width - (f.renderPivotX ?? f.pivotX ?? f.width / 2)) * scale)) + 3;
		const top = -Math.max(...frames.map((f) => f.height * scale)) - 3;
		const width = Math.ceil((right - left) * 2), height = Math.ceil((-top + 3) * 2);
		const { surface, context, layerSurface, layerContext } = mixingSurface(width, height);
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.clearRect(0, 0, surface.width, surface.height);
		context.setTransform(2, 0, 0, 2, -left * 2, -top * 2);
		context.imageSmoothingEnabled = false;
		context.globalCompositeOperation = "lighter";
		for (const layer of layers) {
			context.globalAlpha = layer.weight;
			if (layer.gait) {
				layerContext.setTransform(1, 0, 0, 1, 0, 0);
				layerContext.clearRect(0, 0, layerSurface.width, layerSurface.height);
				layerContext.setTransform(2, 0, 0, 2, -left * 2, -top * 2);
				layerContext.imageSmoothingEnabled = false;
				draw(layerContext, layer.frame, layer.gait, motion);
				context.setTransform(1, 0, 0, 1, 0, 0);
				context.drawImage(layerSurface, 0, 0, width, height, 0, 0, width, height);
				context.setTransform(2, 0, 0, 2, -left * 2, -top * 2);
			} else draw(context, layer.frame, void 0, motion);
		}
		context.globalAlpha = 1;
		context.globalCompositeOperation = "source-over";
		ctx.drawImage(surface, 0, 0, width, height, left, top, width / 2, height / 2);
	}
	// src/game/pose-registration.js
	function registerActorFrames(pixels, width, frames, columns = 3) {
		const referenceHeight = frames[0].height;
		const centers = frames.map((frame, index) => {
			const lowProfile = frame.height < referenceHeight * .55;
			const top = lowProfile ? frame.y : Math.max(frame.y, Math.round(frame.y + frame.height - referenceHeight * .72));
			const bottom = lowProfile ? frame.y + frame.height : Math.min(frame.y + frame.height, Math.round(frame.y + frame.height - referenceHeight * .3));
			const histogram = new Float64Array(frame.width);
			for (let y = top; y < bottom; y++) for (let x = 0; x < frame.width; x++) if (pixels[(y * width + frame.x + x) * 4 + 3] > 180) histogram[x]++;
			const span = lowProfile ? frame.width : Math.min(frame.width, Math.max(1, Math.round(width / columns * .25)));
			let sum = 0, best = -1, start = 0;
			for (let x = 0; x < frame.width; x++) {
				sum += histogram[x];
				if (x >= span) sum -= histogram[x - span];
				if (x >= span - 1 && sum > best) {
					best = sum;
					start = x - span + 1;
				}
			}
			let mass = 0, weighted = 0;
			for (let x = start; x < start + span; x++) {
				mass += histogram[x];
				weighted += histogram[x] * x;
			}
			const cellLeft = Math.round(index % columns * width / columns);
			return frame.x - cellLeft + (mass ? weighted / mass : frame.pivotX ?? frame.width / 2);
		});
		frames.forEach((frame, index) => {
			frame.poseShiftX = centers[index] - centers[0];
			frame.renderPivotX = (frame.pivotX ?? frame.width / 2) + frame.poseShiftX;
		});
	}
	function removeSpriteMatte(pixels) {
		for (let i = 3; i < pixels.length; i += 4) if (pixels[i] <= 180) pixels[i] = 0;
	}
	// src/game/assets.js
	var BACKGROUND = "assets/background/bg-battle-midground.webp";
	var GROUND = "assets/background/bg-battle-ground.webp";
	var levelBackground = (level) => `assets/levels/level-${level}.webp`;
	var CASTLES = ["assets/buildings/castle-player.webp", "assets/buildings/castle-enemy.webp"];
	var VFX = {
		meteor: "assets/vfx/effect-fire-rain.webp",
		heal: "assets/vfx/effect-heal.webp",
		hit: "assets/vfx/effect-hit.webp",
		poof: "assets/vfx/effect-poof.webp",
		arrow: "assets/vfx/projectile-arrow.webp",
		magic: "assets/vfx/projectile-magic.webp"
	};
	[.../* @__PURE__ */ new Set([
		BACKGROUND,
		GROUND,
		"assets/background/bg-battle-midground-2.webp",
		"assets/background/bg-battle-ground-2.webp",
		"assets/background/bg-battle-sky.webp",
		...CASTLES,
		...Object.values(VFX),
		...Array.from({ length: 10 }, (_, index) => levelBackground(index + 1)),
		...Object.values(ACTORS).map((a) => a.asset)
	])];
	var spriteCache = /* @__PURE__ */ new Map();
	var failedAssets = /* @__PURE__ */ new Set();
	function loadSprite(url, columns = 1) {
		const key = `${url}:${columns}`;
		const existing = spriteCache.get(key);
		if (existing) return existing;
		const promise = new Promise((resolve, reject) => {
			const img = new Image();
			const fail = () => {
				clearTimeout(timeout);
				img.onload = null;
				img.onerror = null;
				failedAssets.add(url);
				spriteCache.delete(key);
				reject(/* @__PURE__ */ new Error(`Aset gagal: ${url}`));
			};
			const timeout = setTimeout(fail, 15e3);
			img.decoding = "async";
			img.onload = async () => {
				clearTimeout(timeout);
				try {
					failedAssets.delete(url);
					const frames = [];
					let texture = img;
					if (columns === 1 && !ATLAS_LAYOUTS[url]) frames.push({
						x: 0,
						y: 0,
						width: img.width,
						height: img.height
					});
					else {
						const canvas = document.createElement("canvas");
						canvas.width = img.width;
						canvas.height = img.height;
						const ctx = canvas.getContext("2d", { willReadFrequently: true });
						ctx.drawImage(img, 0, 0);
						const pixels = ctx.getImageData(0, 0, img.width, img.height);
						const data = pixels.data;
						if (ATLAS_LAYOUTS[url]) frames.push(...gridFrames(data, img.width, img.height, ATLAS_LAYOUTS[url]));
						else {
							const counts = new Uint32Array(img.width);
							for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (data[(y * img.width + x) * 4 + 3] > 180) counts[x]++;
							const boundaries = [0];
							for (let col = 1; col < columns; col++) {
								const nominal = Math.round(col * img.width / columns), radius = Math.round(img.width / columns * .22);
								let best = nominal, score = Infinity;
								for (let x = nominal - radius; x <= nominal + radius; x++) {
									const candidate = counts[x] * 1e4 + Math.abs(x - nominal);
									if (candidate < score) {
										best = x;
										score = candidate;
									}
								}
								boundaries.push(best);
							}
							boundaries.push(img.width);
							for (let col = 0; col < columns; col++) {
								const left = boundaries[col], right = boundaries[col + 1];
								let x0 = right, y0 = img.height, x1 = left, y1 = 0;
								for (let y = 0; y < img.height; y++) for (let x = left; x < right; x++) if (data[(y * img.width + x) * 4 + 3] > 180) {
									x0 = Math.min(x0, x);
									x1 = Math.max(x1, x);
									y0 = Math.min(y0, y);
									y1 = Math.max(y1, y);
								}
								frames.push(x0 < x1 ? {
									x: x0,
									y: y0,
									width: x1 - x0 + 1,
									height: y1 - y0 + 1
								} : {
									x: left,
									y: 0,
									width: right - left,
									height: img.height
								});
							}
						}
						if (ATLAS_LAYOUTS[url]?.count === 6 && ATLAS_LAYOUTS[url]?.rows === 2) {
							registerActorFrames(data, img.width, frames);
							removeSpriteMatte(data);
							ctx.putImageData(pixels, 0, 0);
							texture = globalThis.createImageBitmap ? await createImageBitmap(canvas).catch(() => canvas) : canvas;
						}
						if (texture !== canvas) {
							canvas.width = 0;
							canvas.height = 0;
						}
					}
					resolve({
						image: texture,
						frames
					});
				} catch {
					fail();
				}
			};
			img.onerror = fail;
			img.src = assetURL(url);
		});
		spriteCache.set(key, promise);
		return promise;
	}
	function frameCount(id) {
		return ATLAS_LAYOUTS[ACTORS[id]?.asset]?.count || 6;
	}
	function drawSprite(ctx, sprite, frame, x, bottom, height, flip = false, motion = null) {
		sprite.frames[Math.min(sprite.frames.length - 1, Math.max(0, frame))];
		const scale = height / sprite.frames[0].height;
		ctx.save();
		ctx.translate(x, bottom);
		if (flip) ctx.scale(-1, 1);
		if (motion) {
			ctx.rotate(motion.rotation);
			ctx.scale(motion.scaleX, motion.scaleY);
			if (motion.brightness > 1) ctx.filter = `brightness(${motion.brightness})`;
		}
		const draw = (target, index, gait, pose) => {
			const source = sprite.frames[index];
			if (gait) drawGait(target, sprite, source, scale, gait, pose);
			else target.drawImage(sprite.image, source.x, source.y, source.width, source.height, -(source.renderPivotX ?? source.pivotX ?? source.width / 2) * scale, -source.height * scale, source.width * scale, source.height * scale);
		};
		if (motion?.layers) drawMixedFrames(ctx, sprite, motion.layers, scale, motion, draw);
		else draw(ctx, Math.min(sprite.frames.length - 1, Math.max(0, frame)), motion?.gait, motion);
		ctx.restore();
	}
	// src/game/questions.js
	var facts = [
		[
			[
				"Bagian tumbuhan yang paling banyak melakukan fotosintesis adalah ...",
				"Daun",
				"Akar",
				"Biji",
				"Bunga",
				"Daun memiliki klorofil yang menangkap energi cahaya."
			],
			[
				"Air murni membeku pada suhu berapa pada tekanan 1 atmosfer?",
				"0 °C",
				"10 °C",
				"50 °C",
				"100 °C",
				"Titik beku air murni pada 1 atmosfer adalah 0 °C."
			],
			[
				"Organ utama pernapasan manusia adalah ...",
				"Paru-paru",
				"Lambung",
				"Ginjal",
				"Hati",
				"Pertukaran oksigen dan karbon dioksida berlangsung di alveolus paru-paru."
			],
			[
				"Hewan pemakan tumbuhan disebut ...",
				"Herbivora",
				"Karnivora",
				"Omnivora",
				"Insektivora",
				"Herbivora memperoleh makanan terutama dari tumbuhan."
			],
			[
				"Perubahan air cair menjadi uap disebut ...",
				"Penguapan",
				"Pembekuan",
				"Pengembunan",
				"Pencairan",
				"Penguapan adalah perubahan zat cair menjadi gas."
			]
		],
		[
			[
				"Planet terdekat dengan Matahari adalah ...",
				"Merkurius",
				"Venus",
				"Bumi",
				"Mars",
				"Merkurius memiliki orbit terdekat dengan Matahari."
			],
			[
				"Satelit alami Bumi adalah ...",
				"Bulan",
				"Titan",
				"Europa",
				"Phobos",
				"Bulan merupakan satelit alami Bumi."
			],
			[
				"Sumber energi utama Matahari adalah ...",
				"Fusi nuklir",
				"Pembakaran kayu",
				"Gesekan udara",
				"Listrik baterai",
				"Fusi inti hidrogen menjadi helium melepaskan energi di inti Matahari."
			],
			[
				"Planet yang dikenal sebagai planet merah adalah ...",
				"Mars",
				"Jupiter",
				"Neptunus",
				"Venus",
				"Oksida besi pada permukaan Mars memberikan warna kemerahan."
			],
			[
				"Bumi mengelilingi Matahari. Gerakan ini disebut ...",
				"Revolusi",
				"Rotasi",
				"Presipitasi",
				"Konduksi",
				"Revolusi adalah gerakan mengelilingi benda langit lain."
			]
		],
		[
			[
				"Benua terluas di Bumi adalah ...",
				"Asia",
				"Eropa",
				"Australia",
				"Antarktika",
				"Asia memiliki luas daratan terbesar di antara benua."
			],
			[
				"Garis lintang 0 derajat disebut ...",
				"Khatulistiwa",
				"Meridian utama",
				"Garis tanggal",
				"Lingkar kutub",
				"Khatulistiwa membagi Bumi menjadi belahan utara dan selatan."
			],
			[
				"Samudra terluas adalah ...",
				"Pasifik",
				"Atlantik",
				"Hindia",
				"Arktik",
				"Samudra Pasifik memiliki area terluas."
			],
			[
				"Alat untuk menunjukkan arah mata angin adalah ...",
				"Kompas",
				"Barometer",
				"Termometer",
				"Mikroskop",
				"Jarum kompas merespons medan magnet Bumi."
			],
			[
				"Skala peta 1:100.000 berarti 1 cm di peta mewakili ...",
				"1 km",
				"10 m",
				"100 km",
				"10 km",
				"100.000 cm sama dengan 1.000 m atau 1 km."
			]
		],
		[
			[
				"Satuan SI untuk gaya adalah ...",
				"Newton",
				"Watt",
				"Joule",
				"Volt",
				"Gaya diukur dalam newton (N)."
			],
			[
				"Alat untuk mengukur kuat arus listrik adalah ...",
				"Amperemeter",
				"Barometer",
				"Higrometer",
				"Termometer",
				"Amperemeter mengukur arus dalam ampere."
			],
			[
				"Bahan yang menghantarkan listrik dengan baik disebut ...",
				"Konduktor",
				"Isolator",
				"Evaporator",
				"Reflektor",
				"Konduktor, seperti tembaga, memungkinkan muatan listrik bergerak dengan mudah."
			],
			[
				"Energi benda karena gerakannya disebut ...",
				"Energi kinetik",
				"Energi kimia",
				"Energi nuklir",
				"Energi potensial gravitasi",
				"Energi kinetik bergantung pada massa dan kuadrat kecepatan."
			],
			[
				"Cahaya berpindah dari udara ke air dan berubah arah. Ini disebut ...",
				"Pembiasan",
				"Penguapan",
				"Konduksi",
				"Pembakaran",
				"Pembiasan terjadi ketika cahaya melewati medium dengan indeks bias berbeda."
			]
		],
		[
			[
				"Komponen komputer yang mengeksekusi instruksi utama adalah ...",
				"CPU",
				"Monitor",
				"Keyboard",
				"Speaker",
				"CPU memproses instruksi program."
			],
			[
				"Satu byte terdiri dari ...",
				"8 bit",
				"2 bit",
				"4 bit",
				"16 bit",
				"Satu byte berisi delapan bit."
			],
			[
				"Memori kerja sementara yang umumnya kehilangan data saat daya mati adalah ...",
				"RAM",
				"SSD",
				"DVD",
				"Flashdisk",
				"RAM bersifat volatil dan membutuhkan daya untuk mempertahankan data."
			],
			[
				"Sistem bilangan biner memakai digit ...",
				"0 dan 1",
				"1 dan 2",
				"0 sampai 7",
				"0 sampai 9",
				"Biner adalah sistem bilangan berbasis dua."
			],
			[
				"Langkah yang paling aman untuk kata sandi akun berbeda adalah ...",
				"Gunakan kata sandi unik",
				"Pakai tanggal lahir",
				"Bagikan ke teman",
				"Pakai satu sandi untuk semua",
				"Kata sandi unik mengurangi dampak bila satu akun bocor."
			]
		],
		[
			[
				"Organ yang memompa darah ke seluruh tubuh adalah ...",
				"Jantung",
				"Paru-paru",
				"Lambung",
				"Pankreas",
				"Kontraksi otot jantung mendorong aliran darah."
			],
			[
				"Sel darah yang terutama membawa oksigen adalah ...",
				"Sel darah merah",
				"Sel darah putih",
				"Trombosit",
				"Sel saraf",
				"Hemoglobin pada sel darah merah mengikat oksigen."
			],
			[
				"Ginjal terutama berfungsi untuk ...",
				"Menyaring darah",
				"Memompa darah",
				"Mengolah suara",
				"Menggerakkan tulang",
				"Ginjal menyaring darah dan membantu mengatur cairan serta elektrolit."
			],
			[
				"Zat gizi utama untuk membangun dan memperbaiki jaringan adalah ...",
				"Protein",
				"Air",
				"Serat",
				"Garam dapur",
				"Protein menyediakan asam amino untuk membangun dan memperbaiki jaringan."
			],
			[
				"Tulang dan otot bekerja sama terutama untuk ...",
				"Menggerakkan tubuh",
				"Menghasilkan empedu",
				"Menyaring urine",
				"Mencerna lemak",
				"Otot menarik tulang melalui tendon sehingga terjadi gerakan."
			]
		],
		[
			[
				"Organisme pembuat makanan sendiri disebut ...",
				"Produsen",
				"Konsumen",
				"Predator",
				"Parasit",
				"Tumbuhan hijau adalah contoh produsen melalui fotosintesis."
			],
			[
				"Hubungan lebah dan bunga umumnya termasuk ...",
				"Mutualisme",
				"Parasitisme",
				"Predasi",
				"Kompetisi",
				"Lebah mendapat nektar dan bunga terbantu penyerbukannya."
			],
			[
				"Pengurai dalam ekosistem contohnya ...",
				"Jamur",
				"Elang",
				"Kelinci",
				"Rumput",
				"Banyak jamur menguraikan bahan organik mati."
			],
			[
				"Gas yang diserap tumbuhan dalam fotosintesis adalah ...",
				"Karbon dioksida",
				"Helium",
				"Hidrogen",
				"Neon",
				"Karbon dioksida dan air digunakan untuk membentuk gula dalam fotosintesis."
			],
			[
				"Keanekaragaman makhluk hidup disebut ...",
				"Biodiversitas",
				"Gravitasi",
				"Evaporasi",
				"Konduktivitas",
				"Biodiversitas mencakup keragaman gen, spesies, dan ekosistem."
			]
		],
		[
			[
				"Proklamasi Kemerdekaan Indonesia dibacakan pada ...",
				"17 Agustus 1945",
				"1 Juni 1945",
				"28 Oktober 1928",
				"10 November 1945",
				"Proklamasi dibacakan pada 17 Agustus 1945 di Jakarta."
			],
			[
				"Sumpah Pemuda diperingati setiap ...",
				"28 Oktober",
				"17 Agustus",
				"21 April",
				"1 Mei",
				"Kongres Pemuda II melahirkan Sumpah Pemuda pada 28 Oktober 1928."
			],
			[
				"Dasar negara Indonesia adalah ...",
				"Pancasila",
				"Sumpah Pemuda",
				"Bhinneka Tunggal Ika",
				"Indonesia Raya",
				"Pancasila merupakan dasar negara Indonesia."
			],
			[
				"Lambang negara Indonesia adalah ...",
				"Garuda Pancasila",
				"Banteng Merah",
				"Merpati Putih",
				"Harimau Sumatra",
				"Garuda Pancasila menjadi lambang negara Indonesia."
			],
			[
				"Semboyan Bhinneka Tunggal Ika bermakna ...",
				"Berbeda-beda tetapi tetap satu",
				"Bersatu kita maju",
				"Belajar sepanjang hayat",
				"Kerja keras bersama",
				"Semboyan ini menegaskan persatuan dalam keberagaman."
			]
		],
		[
			[
				"Rumus kimia air adalah ...",
				"H₂O",
				"CO₂",
				"O₂",
				"NaCl",
				"Molekul air terdiri dari dua atom hidrogen dan satu atom oksigen."
			],
			[
				"Partikel bermuatan negatif dalam atom adalah ...",
				"Elektron",
				"Proton",
				"Neutron",
				"Inti atom",
				"Elektron memiliki muatan negatif."
			],
			[
				"Satuan SI energi adalah ...",
				"Joule",
				"Ampere",
				"Kelvin",
				"Meter",
				"Energi dan usaha diukur dalam joule."
			],
			[
				"Larutan dengan pH 7 pada 25 °C bersifat ...",
				"Netral",
				"Asam kuat",
				"Basa kuat",
				"Selalu beracun",
				"pH 7 pada 25 °C menunjukkan larutan netral."
			],
			[
				"Gaya gravitasi Bumi membuat benda ...",
				"Tertarik menuju Bumi",
				"Selalu mengapung",
				"Kehilangan massa",
				"Berubah menjadi gas",
				"Gravitasi merupakan gaya tarik antara benda bermassa."
			]
		],
		[
			[
				"Energi terbarukan dapat diperoleh dari ...",
				"Cahaya Matahari",
				"Batu bara",
				"Minyak bumi",
				"Gas alam",
				"Energi surya tersedia kembali secara alami dalam skala waktu manusia."
			],
			[
				"Dalam eksperimen, variabel yang sengaja diubah disebut ...",
				"Variabel bebas",
				"Variabel terikat",
				"Variabel kontrol",
				"Kesimpulan",
				"Variabel bebas diubah untuk mengamati pengaruhnya terhadap variabel terikat."
			],
			[
				"Data yang dapat diukur dan dinyatakan sebagai angka disebut ...",
				"Kuantitatif",
				"Kualitatif",
				"Fiktif",
				"Naratif",
				"Data kuantitatif berbentuk jumlah atau ukuran numerik."
			],
			[
				"Cara memeriksa informasi yang meragukan adalah ...",
				"Bandingkan sumber tepercaya",
				"Langsung sebarkan",
				"Percaya judul saja",
				"Hitung jumlah emoji",
				"Periksa bukti, konteks, dan beberapa sumber tepercaya."
			],
			[
				"Dalam daur air, uap air berubah menjadi tetes air melalui ...",
				"Kondensasi",
				"Evaporasi",
				"Infiltrasi",
				"Transpirasi",
				"Kondensasi atau pengembunan membentuk tetes air dari uap."
			]
		]
	];
	function math(level, n) {
		let prompt, result, explanation;
		const a = level + n + 2;
		switch (level) {
			case 1:
				result = a * 10;
				prompt = `Berapa 10% dari ${a * 100}?`;
				explanation = `10% × ${a * 100} = ${result}.`;
				break;
			case 2:
				result = a * 3;
				prompt = `Perbandingan merah : biru = 2 : 3. Jika merah ${a * 2}, berapa biru?`;
				explanation = `Satu bagian = ${a}. Biru = 3 × ${a} = ${result}.`;
				break;
			case 3:
				result = a * 2;
				prompt = `Jarak ${a * 6} km ditempuh dalam 3 jam. Berapa kecepatan rata-rata (km/jam)?`;
				explanation = `Kecepatan = jarak ÷ waktu = ${a * 6} ÷ 3 = ${result}.`;
				break;
			case 4:
				result = a * (n + 3);
				prompt = `Luas persegi panjang dengan panjang ${a} cm dan lebar ${n + 3} cm adalah ... cm²`;
				explanation = `Luas = panjang × lebar = ${result} cm².`;
				break;
			case 5:
				result = a * 3;
				prompt = `Berapa 3/4 dari ${a * 4}?`;
				explanation = `${a * 4} ÷ 4 × 3 = ${result}.`;
				break;
			case 6:
				result = a + 2;
				prompt = `Rata-rata dari ${a}, ${a + 2}, dan ${a + 4} adalah ...`;
				explanation = `Jumlah dibagi 3 = ${(a + 2) * 3} ÷ 3 = ${result}.`;
				break;
			case 7:
				result = a + 12;
				prompt = `Lanjutkan pola: ${a}, ${a + 3}, ${a + 6}, ${a + 9}, ...`;
				explanation = `Setiap suku bertambah 3, jadi berikutnya ${result}.`;
				break;
			case 8:
				result = 60 + n * 15;
				prompt = `Berapa menit dalam 1 jam ${n * 15} menit?`;
				explanation = `1 jam = 60 menit. Total = 60 + ${n * 15} = ${result}.`;
				break;
			case 9:
				result = a;
				prompt = `Jika 3x + 6 = ${3 * a + 6}, berapa x?`;
				explanation = `Kurangi 6, lalu bagi 3: x = ${result}.`;
				break;
			default:
				result = a * 8;
				prompt = `Barang seharga ${a * 10} ribu didiskon 20%. Harga akhirnya ... ribu.`;
				explanation = `Bayar 80% × ${a * 10} = ${result} ribu.`;
		}
		return {
			id: `l${level}-math-${n}`,
			topic: "Matematika terapan",
			prompt,
			options: [
				result,
				result + 3,
				result - 2,
				result + 8
			].map(String),
			answer: 0,
			explanation
		};
	}
	var QUESTIONS = facts.map((entries, i) => [...Array.from({ length: 5 }, (_, n) => math(i + 1, n)), ...entries.map(([prompt, correct, b, c, d, explanation], n) => ({
		id: `l${i + 1}-knowledge-${n}`,
		topic: "Pengetahuan umum",
		prompt,
		options: [
			correct,
			b,
			c,
			d
		],
		answer: 0,
		explanation
	}))]);
	function shuffleQuestion(q, random) {
		const order = [
			0,
			1,
			2,
			3
		];
		for (let i = 3; i > 0; i--) {
			const j = Math.floor(random() * (i + 1));
			[order[i], order[j]] = [order[j], order[i]];
		}
		return {
			...q,
			options: order.map((i) => q.options[i]),
			answer: order.indexOf(q.answer)
		};
	}
	// src/game/animation.js
	var ANIMATION_CLIPS = Object.freeze({
		idle: {
			keyframes: 4,
			duration: 1.8,
			loop: true
		},
		walk: {
			keyframes: 8,
			stride: 24,
			loop: true
		},
		attack: {
			keyframes: 6,
			duration: .4,
			loop: false
		},
		hit: {
			keyframes: 2,
			duration: .14,
			loop: false
		},
		death: {
			keyframes: 6,
			duration: .65,
			loop: false
		}
	});
	var clamp$3 = (value) => Math.max(0, Math.min(1, value));
	var cycle = (value) => (value % 1 + 1) % 1;
	var smooth$2 = (value) => value * value * (3 - 2 * value);
	var ATTACK_CONTACT = 1 / 3;
	function interpolatedX(entity, alpha) {
		return (entity.previousX ?? entity.x) + (entity.x - (entity.previousX ?? entity.x)) * clamp$3(alpha);
	}
	function sample(values, progress, loop = false) {
		const position = loop ? cycle(progress) * values.length : clamp$3(progress) * (values.length - 1);
		const index = Math.floor(position), next = loop ? (index + 1) % values.length : Math.min(index + 1, values.length - 1);
		const t = position - index;
		const before = loop ? (index - 1 + values.length) % values.length : Math.max(0, index - 1);
		const after = loop ? (next + 1) % values.length : Math.min(values.length - 1, next + 1);
		const m0 = !loop && index === 0 ? 0 : (values[next] - values[before]) / 2;
		const m1 = !loop && next === values.length - 1 ? 0 : (values[after] - values[index]) / 2;
		return (2 * t * t * t - 3 * t * t + 1) * values[index] + (t * t * t - 2 * t * t + t) * m0 + (-2 * t * t * t + 3 * t * t) * values[next] + (t * t * t - t * t) * m1;
	}
	function frameLayers(from, to, progress) {
		const weight = smooth$2(clamp$3(progress));
		if (from === to || weight <= 0) return [{
			frame: from,
			weight: 1
		}];
		if (weight >= 1) return [{
			frame: to,
			weight: 1
		}];
		return [{
			frame: from,
			weight: 1 - weight
		}, {
			frame: to,
			weight
		}];
	}
	function effectPose(effect, partialStep = 0, reducedMotion = false) {
		const duration = effect.duration ?? 1;
		const age = Math.min(duration, Math.max(0, duration - effect.life + partialStep));
		const progress = age / duration;
		return {
			age,
			progress,
			opacity: 1 - smooth$2(clamp$3((progress - .35) / .65)),
			rise: reducedMotion ? 0 : (1 - (1 - progress) ** 2) * 28
		};
	}
	function actorPose(actor, seconds, frames, reducedMotion, partialStep = 0) {
		const direction = actor.team === 0 ? 1 : -1;
		const layout = {
			attack: frames >= 6 ? [2, 3] : [2, 2],
			hit: frames - 2
		};
		const pose = {
			state: "idle",
			frame: 0,
			keyframe: 0,
			progress: 0,
			offsetX: 0,
			offsetY: 0,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
			brightness: 1,
			opacity: 1
		};
		function state(name, progress) {
			const clip = ANIMATION_CLIPS[name];
			pose.state = name;
			pose.progress = clip.loop ? cycle(progress) : clamp$3(progress);
			pose.keyframe = Math.min(clip.keyframes - 1, Math.floor(pose.progress * clip.keyframes));
		}
		function motion(x, y, scaleX, scaleY, rotation, loop = false) {
			if (reducedMotion) return;
			pose.offsetX = direction * sample(x, pose.progress, loop);
			pose.offsetY = sample(y, pose.progress, loop);
			pose.scaleX = sample(scaleX, pose.progress, loop);
			pose.scaleY = sample(scaleY, pose.progress, loop);
			pose.rotation = direction * sample(rotation, pose.progress, loop);
		}
		function impact() {
			if (reducedMotion || actor.hurtFor <= 0) return;
			const progress = clamp$3(1 - Math.max(0, actor.hurtFor - partialStep) / ANIMATION_CLIPS.hit.duration);
			const recoil = Math.sin(progress * Math.PI);
			pose.offsetX -= direction * recoil * 2.5;
			pose.scaleX *= 1 - recoil * .025;
			pose.scaleY *= 1 + recoil * .015;
			pose.rotation -= direction * recoil * .015;
			pose.brightness = 1 + (1 - progress) * .3;
		}
		function layers(from, to, progress) {
			pose.layers = frameLayers(from, to, progress);
			if (actor.walkBlend > .002) {
				const profile = gaitProfile(actor.kind);
				const phase = (actor.travelDistance ?? actor.x) / (profile.stride * (actor.gaitScale ?? 1)) + actor.id * .17;
				for (const layer of pose.layers) if (layer.frame === 0 && profile.limbs) layer.gait = gaitPose(actor.kind, phase, actor.walkBlend, reducedMotion, actor.gaitScale ?? 1);
			}
		}
		if (actor.hp <= 0) {
			state("death", (actor.deadFor + partialStep) / ANIMATION_CLIPS.death.duration);
			pose.frame = frames - 1;
			pose.opacity = 1 - smooth$2(pose.progress);
			layers(0, frames - 1, (actor.deadFor + partialStep) / .18);
			motion([
				0,
				-1,
				-2,
				-2,
				-2,
				-2
			], [
				0,
				1,
				2,
				3,
				3,
				3
			], [
				1,
				1.02,
				1.04,
				1.05,
				1.05,
				1.05
			], [
				1,
				.96,
				.9,
				.85,
				.82,
				.82
			], [
				0,
				-.025,
				-.04,
				-.05,
				-.05,
				-.05
			]);
			return pose;
		}
		if (actor.hurtFor > 0 && actor.attackPose <= 0 && !actor.moving && !(actor.walkBlend > .002)) {
			state("hit", 1 - Math.max(0, actor.hurtFor - partialStep) / ANIMATION_CLIPS.hit.duration);
			pose.frame = layout.hit;
			if (pose.progress < .25) layers(0, layout.hit, pose.progress / .25);
			else layers(layout.hit, 0, (pose.progress - .4) / .6);
			impact();
			return pose;
		}
		if (actor.attackPose > 0) {
			state("attack", 1 - Math.max(0, actor.attackPose - partialStep) / (actor.attackDuration || ANIMATION_CLIPS.attack.duration));
			const p = pose.progress;
			pose.frame = p + 1e-9 < .3333333333333333 ? layout.attack[0] : p < 5 / 6 ? layout.attack[1] : 0;
			if (p < .18) layers(0, layout.attack[0], p / .18);
			else if (p < .3333333333333333) layers(layout.attack[0], layout.attack[1], (p - .18) / .15333333333333332);
			else layers(layout.attack[1], 0, (p - .58) / .42);
			if (!reducedMotion) {
				const reach = [
					"archer",
					"mage",
					"druid"
				].includes(actor.kind) ? .3 : [
					"golem",
					"stone",
					"croc"
				].includes(actor.kind) ? .75 : 1;
				const strike = p < .18 ? -2 * smooth$2(p / .18) : p < .3333333333333333 ? -2 + 9 * smooth$2((p - .18) / .15333333333333332) : 7 * (1 - smooth$2((p - ATTACK_CONTACT) / .6666666666666667));
				pose.offsetX = direction * strike * reach;
				pose.offsetY = -Math.max(0, strike) * .12 * reach;
				pose.rotation = direction * strike * .004 * reach;
				pose.scaleX = 1 + strike * .003 * reach;
				pose.scaleY = 1 - strike * .002 * reach;
			}
			impact();
			return pose;
		}
		if (actor.moving || actor.walkBlend > .002) {
			state("walk", (actor.travelDistance ?? actor.x) / (gaitProfile(actor.kind).stride * (actor.gaitScale ?? 1)) + actor.id * .17);
			pose.frame = 0;
			const weight = actor.walkBlend ?? 1;
			const profile = gaitProfile(actor.kind);
			if (!reducedMotion) {
				const step = Math.sin(pose.progress * Math.PI * 2);
				pose.offsetY = -(step ** 2) * (profile.type === "heavy" ? .8 : 1.4) * weight;
				if (profile.type === "slime") {
					pose.scaleX = 1 + step * .045 * weight;
					pose.scaleY = 1 - step * .045 * weight;
				}
			}
			if (profile.limbs) pose.gait = gaitPose(actor.kind, pose.progress, weight, reducedMotion, actor.gaitScale ?? 1);
		} else {
			state("idle", seconds / ANIMATION_CLIPS.idle.duration + actor.id * .17);
			if (!reducedMotion) {
				const breath = Math.sin(pose.progress * Math.PI * 2);
				pose.scaleX = 1 - breath * .003;
				pose.scaleY = 1 + breath * .006;
			}
		}
		impact();
		if (!reducedMotion && actor.age !== void 0 && actor.age < .16) pose.opacity *= .75 + .25 * smooth$2(clamp$3((actor.age + partialStep) / .16));
		return pose;
	}
	// src/game/fire-rain.js
	var clamp$2 = (value) => Math.max(0, Math.min(1, value));
	var smooth$1 = (value) => value * value * (3 - 2 * value);
	var FIRE_FALL_TIME = .6;
	var FIRE_BURST_TIME = .42;
	var fireImpactTime = (seed) => FIRE_FALL_TIME + seed % 3 * .035;
	function fireImpactShake(seconds, impactAt = -Infinity, reducedMotion = false) {
		const age = seconds - impactAt;
		if (reducedMotion || age < 0 || age >= .22) return {
			x: 0,
			y: 0
		};
		const strength = 2.6 * (1 - age / .22) ** 2 * Math.min(1, age / .015);
		return {
			x: Math.sin(age * 95) * strength,
			y: Math.sin(age * 125) * strength * .55
		};
	}
	function fireRainPose(age, x, groundY, skyTop, reducedMotion = false, seed = 0, castleTop = skyTop + 100) {
		const delay = fireImpactTime(seed) - FIRE_FALL_TIME;
		const duration = FIRE_FALL_TIME;
		const time = age - delay;
		const progress = clamp$2(time / duration);
		const descent = .3 * progress + .7 * progress ** 2;
		const startY = reducedMotion ? groundY - 40 : Math.min(skyTop - 56, castleTop - 88);
		const drift = reducedMotion ? 0 : 42;
		const impact = clamp$2((time - duration) / FIRE_BURST_TIME);
		return {
			x: x - drift * (1 - descent),
			y: startY + (groundY - startY) * descent,
			rotation: Math.atan2(groundY - startY, drift) - Math.PI / 4,
			falling: time >= 0 && time < duration,
			height: reducedMotion ? 48 : 128,
			impact,
			impactOpacity: time >= duration ? 1 - smooth$1(impact) : 0,
			impactHeight: reducedMotion ? 34 : 66 + 38 * Math.sin(Math.PI * Math.min(1, impact / .7))
		};
	}
	function drawFireRain(ctx, sprite, impactSprite, age, x, groundY, skyTop, reducedMotion, seed, castleTop) {
		const pose = fireRainPose(age, x, groundY, skyTop, reducedMotion, seed, castleTop);
		ctx.save();
		if (pose.falling) {
			ctx.globalAlpha = 1;
			ctx.save();
			ctx.translate(pose.x, pose.y);
			ctx.rotate(pose.rotation);
			if (sprite) {
				const frame = sprite.frames[0], scale = pose.height / frame.height;
				ctx.drawImage(sprite.image, frame.x, frame.y, frame.width, frame.height, -frame.width * scale * .82, -pose.height * .86, frame.width * scale, pose.height);
			} else {
				ctx.rotate(-Math.PI / 4);
				ctx.fillStyle = "#d75a2c";
				ctx.fillRect(-9, -pose.height * .7, 18, pose.height * .7);
				ctx.fillStyle = "#ffe4a0";
				ctx.fillRect(-5, -pose.height * .26, 10, pose.height * .26);
			}
			ctx.restore();
		}
		if (pose.impactOpacity > 0) {
			const strength = pose.impactOpacity;
			const size = pose.impactHeight;
			ctx.globalAlpha = strength * (reducedMotion ? .75 : .9);
			ctx.save();
			ctx.translate(x, groundY);
			if (!reducedMotion) {
				ctx.strokeStyle = "#ffc376";
				ctx.lineWidth = 3;
				ctx.beginPath();
				ctx.ellipse(0, -1, 18 + 58 * pose.impact, 4 + 9 * pose.impact, 0, 0, Math.PI * 2);
				ctx.stroke();
				for (let i = 0; i < 8; i++) {
					const angle = -Math.PI + (i + .5) * Math.PI / 8;
					const distance = 15 + (56 + i % 3 * 9) * pose.impact;
					ctx.fillStyle = i % 2 ? "#ffe4a0" : "#f29138";
					const side = 3 + i % 2 * 2;
					ctx.fillRect(Math.cos(angle) * distance, -8 + Math.sin(angle) * distance + 24 * pose.impact ** 2, side, side);
				}
			}
			drawBlast(ctx, size, "#ad4128");
			drawBlast(ctx, size * .77, "#f38b32");
			drawBlast(ctx, size * .45, "#ffe4a0");
			ctx.restore();
			ctx.globalAlpha = strength;
			if (impactSprite) drawSprite(ctx, impactSprite, 0, x, groundY - size * .18, reducedMotion ? 20 : size * .6);
		}
		ctx.restore();
	}
	var BLAST_OUTLINE = [
		[-.42, 0],
		[-.42, -.18],
		[-.6, -.18],
		[-.6, -.4],
		[-.42, -.4],
		[-.42, -.65],
		[-.23, -.65],
		[-.23, -.83],
		[-.1, -.83],
		[-.1, -1],
		[.1, -1],
		[.1, -.83],
		[.28, -.83],
		[.28, -.6],
		[.45, -.6],
		[.45, -.35],
		[.6, -.35],
		[.6, -.15],
		[.4, -.15],
		[.4, 0]
	];
	function drawBlast(ctx, size, color) {
		ctx.fillStyle = color;
		ctx.beginPath();
		for (const [x, y] of BLAST_OUTLINE) ctx.lineTo(x * size, y * size);
		ctx.closePath();
		ctx.fill();
	}
	// src/game/quiz-rewards.js
	var QUIZ_REWARD_DURATION = 1.4;
	var rewardAmount = (amount) => Number(amount.toFixed(2)).toLocaleString("id-ID", { maximumFractionDigits: 2 });
	var rewardText = (reward) => `+${rewardAmount(reward.amount)} ${reward.kind === "mana" ? "Mana" : "HP Benteng"}`;
	function drawCastleRepair(ctx, x, top, height, life, reducedMotion) {
		const progress = Math.max(0, Math.min(1, 1 - life / QUIZ_REWARD_DURATION));
		const opacity = Math.min(1, life / .35);
		ctx.save();
		ctx.globalAlpha = opacity;
		ctx.strokeStyle = "#a9edb0";
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.ellipse(x, top + height + 1, Math.min(74, height * .45), 8, 0, 0, Math.PI * 2);
		ctx.stroke();
		if (!reducedMotion) {
			ctx.fillStyle = "#e8cf8b";
			for (let i = 0; i < 5; i++) {
				const t = Math.max(0, Math.min(1, (progress - i * .06) / .65));
				ctx.globalAlpha = opacity * Math.sin(t * Math.PI);
				ctx.fillRect(x + (i - 2) * 17, top + height * (.5 + i % 2 * .2) - t * 24, 5, 5);
			}
		}
		ctx.globalAlpha = opacity;
		ctx.save();
		ctx.translate(x + height * .2, top + height * .43);
		ctx.rotate(reducedMotion ? -.35 : -.55 + Math.sin(Math.min(1, progress / .65) * Math.PI) * .65);
		ctx.fillStyle = "#172c29";
		ctx.fillRect(-5, -5, 10, 35);
		ctx.fillRect(-20, -15, 40, 20);
		ctx.fillStyle = "#ba8b4b";
		ctx.fillRect(-2, -2, 4, 29);
		ctx.fillStyle = "#efd599";
		ctx.fillRect(-17, -12, 34, 14);
		ctx.fillStyle = "#b6c9c5";
		ctx.fillRect(-17, -12, 9, 14);
		ctx.restore();
		ctx.fillStyle = "#173b2d";
		ctx.fillRect(x - 25, top + height * .67 - 12, 12, 28);
		ctx.fillRect(x - 33, top + height * .67 - 4, 28, 12);
		ctx.fillStyle = "#d9ffc1";
		ctx.fillRect(x - 22, top + height * .67 - 9, 6, 22);
		ctx.fillRect(x - 30, top + height * .67 - 1, 22, 6);
		ctx.restore();
	}
	// src/game/castle-defense.js
	var CASTLE_DEFENSE = Object.freeze({
		threshold: .5,
		range: 220,
		damage: 10,
		attackTime: .4,
		projectileSpeed: 420,
		recoilTime: .12
	});
	var castleUnderHalf = (hp, maxHP) => hp > 0 && hp < maxHP * CASTLE_DEFENSE.threshold;
	var castleMuzzleX = (team, trackLength) => team === 0 ? 70 : trackLength - 70;
	// src/game/engine.js
	function seededRandom(seed) {
		let state = seed >>> 0;
		return () => {
			state = Math.imul(state, 1664525) + 1013904223 >>> 0;
			return state / 4294967296;
		};
	}
	var GameEngine = class {
		level;
		deck;
		upgrades;
		battleId;
		actors = [];
		projectiles = [];
		effects = [];
		fireStrikes = [];
		fireImpactAt = -Infinity;
		fireImpactReady = false;
		hp;
		maxHP;
		enemyHP;
		enemyMaxHP;
		mana = 60;
		seconds = 0;
		cooldowns = [
			0,
			0,
			0,
			0,
			0
		];
		fire = 0;
		heal = 0;
		quizCooldown = 0;
		repairs = 0;
		paused = false;
		speed = 1;
		quiz = null;
		quizReward = null;
		rewardId = 0;
		result = null;
		wave = -1;
		nextWave = 5;
		summoned = 0;
		questions = 0;
		correct = 0;
		message = "Siapkan garis depan. Wave pertama segera datang.";
		camera = 0;
		manualCameraUntil = 0;
		actorId = 0;
		spawnIndex = 0;
		spawnTimer = 0;
		effectId = 0;
		usedQuestions = /* @__PURE__ */ new Set();
		events = [];
		messageTimer = 4;
		accumulator = 0;
		random;
		bossSpawned = false;
		castleDefenses = Array.from({ length: 2 }, () => ({
			cooldown: 0,
			recoil: 0,
			targetId: null
		}));
		constructor(level, save, seed = Date.now(), battleId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${seed}`) {
			this.level = LEVELS[level - 1];
			if (!this.level) throw new Error("Level tidak ditemukan");
			this.deck = [...save.deck];
			this.upgrades = { ...save.upgrades };
			this.random = seededRandom(seed);
			this.battleId = battleId;
			this.maxHP = Math.round(1200 * (1 + .1 * (save.upgrades.castle - 1)));
			this.hp = this.maxHP;
			this.enemyHP = this.enemyMaxHP = this.level.castleHP;
		}
		get active() {
			return this.actors.filter((a) => a.hp > 0);
		}
		get busy() {
			return this.paused || !!this.quiz || !!this.result;
		}
		drainEvents() {
			const result = this.events;
			this.events = [];
			return result;
		}
		notify(message) {
			this.message = message;
			this.messageTimer = 3;
		}
		command(command) {
			if (this.result) return false;
			if (command.type === "pause") {
				this.paused = command.value;
				return true;
			}
			if (this.paused) return false;
			if (command.type === "answer") return this.answer(command.choice);
			if (command.type === "closeQuiz") {
				if (this.quiz?.phase === "feedback") {
					if (this.quiz.reward) this.quizReward = {
						...this.quiz.reward,
						life: QUIZ_REWARD_DURATION
					};
					this.quiz = null;
					return true;
				}
				return false;
			}
			if (this.quiz) return false;
			if (command.type === "speed") {
				this.speed = this.speed === 1 ? 2 : 1;
				return true;
			}
			if (command.type === "summon") {
				const id = this.deck[command.slot];
				if (!id) return false;
				const def = UNITS[id];
				if (this.active.filter((a) => a.team === 0).length >= 12) {
					this.notify("Batas 12 pasukan tercapai. Tunggu ruang di garis depan.");
					return false;
				}
				if (this.mana < def.cost || this.cooldowns[command.slot] > 0) return false;
				this.spawn(id, 0);
				this.mana -= def.cost;
				this.cooldowns[command.slot] = def.cooldown;
				this.summoned++;
				this.events.push({
					type: "sound",
					sound: "summon"
				});
				return true;
			}
			if (command.type === "skill") {
				const fire = command.skill === "fire";
				if ((fire ? this.fire : this.heal) > 0) return false;
				const targets = this.active.filter((a) => a.team === (fire ? 1 : 0) && (fire || a.hp < a.maxHP));
				if (!targets.length) {
					this.notify(fire ? "Belum ada musuh untuk diserang." : "Belum ada pasukan yang perlu dipulihkan.");
					return false;
				}
				if (fire) this.fireImpactReady = true;
				for (const a of targets) if (fire) {
					this.fireStrikes.push({
						targetId: a.id,
						remaining: fireImpactTime(a.id)
					});
					this.fx(a.x, "", "#f0aa64", "meteor", {
						actorId: a.id,
						actorKind: a.kind,
						followTarget: true
					});
				} else {
					const amount = Math.min(a.maxHP - a.hp, Math.round(a.maxHP * .5) + 60);
					a.hp += amount;
					this.fx(a.x, `+${amount}`, "#b7db9b", "heal", {
						actorId: a.id,
						actorKind: a.kind,
						followTarget: true
					});
				}
				if (fire) this.fire = 30;
				else this.heal = 25;
				this.events.push({
					type: "sound",
					sound: fire ? "fire" : "heal"
				});
				return true;
			}
			if (command.type === "quiz") {
				if (this.quizCooldown > 0 || command.kind === "mana" && this.mana >= 200 || command.kind === "repair" && (this.repairs >= 3 || this.hp >= this.maxHP)) return false;
				const bank = QUESTIONS[this.level.id - 1];
				if (this.usedQuestions.size >= bank.length) this.usedQuestions.clear();
				const pool = bank.filter((q) => !this.usedQuestions.has(q.id));
				const q = pool[Math.floor(this.random() * pool.length)];
				this.usedQuestions.add(q.id);
				this.quiz = {
					question: shuffleQuestion(q, this.random),
					kind: command.kind,
					remaining: 15,
					phase: "answering"
				};
				return true;
			}
			return false;
		}
		answer(choice) {
			if (!this.quiz || this.quiz.phase !== "answering" || !Number.isInteger(choice) || choice < -1 || choice > 3) return false;
			const q = this.quiz;
			q.phase = "feedback";
			q.selected = choice;
			q.correct = choice === q.question.answer;
			this.questions++;
			this.quizCooldown = 30;
			if (q.correct) {
				this.correct++;
				const before = q.kind === "mana" ? this.mana : this.hp;
				if (q.kind === "mana") this.mana = Math.min(200, this.mana + 40 + 5 * this.level.id);
				else {
					this.hp = Math.min(this.maxHP, this.hp + this.maxHP * .25);
					this.repairs++;
				}
				const amount = (q.kind === "mana" ? this.mana : this.hp) - before;
				if (amount > .001) q.reward = {
					id: ++this.rewardId,
					kind: q.kind,
					amount
				};
			}
			this.events.push({
				type: "sound",
				sound: q.reward ? q.reward.kind : q.correct ? "correct" : "wrong"
			});
			return true;
		}
		spawn(kind, team) {
			const def = ACTORS[kind];
			const scale = team === 0 ? 1 + .08 * ((this.upgrades[kind] || 1) - 1) : 1 + (this.level.id - 1) * .035;
			const hp = Math.round(def.hp * scale);
			const x = team === 0 ? 65 : this.level.trackLength - 65;
			const actor = {
				id: ++this.actorId,
				kind,
				team,
				x,
				previousX: x,
				age: 0,
				velocity: 0,
				travelDistance: 0,
				previousTravelDistance: 0,
				walkBlend: 0,
				previousWalkBlend: 0,
				hp,
				maxHP: hp,
				damage: Math.round(def.damage * scale),
				heal: Math.round((def.heal || 0) * scale),
				timer: .25,
				attackPose: 0,
				pendingAttack: null,
				attackDuration: ANIMATION_CLIPS.attack.duration,
				hurtFor: 0,
				deadFor: 0,
				specialTimer: 10,
				telegraph: 0,
				moving: true
			};
			this.actors.push(actor);
			if (team === 1 && kind === this.level.boss) this.bossSpawned = true;
			return actor;
		}
		fx(x, text, color, kind = "text", anchor = {}) {
			const duration = kind === "meteor" ? fireImpactTime(anchor.actorId ?? 0) + FIRE_BURST_TIME + .02 : kind === "hit" ? .7 : 1;
			if (this.effects.length < 100) this.effects.push({
				x,
				id: ++this.effectId,
				...anchor,
				text,
				color,
				life: duration,
				duration,
				kind
			});
		}
		damage(target, amount, magic) {
			if (target.hp <= 0) return;
			const dealt = Math.max(1, Math.round(amount * (magic ? 1 : 1 - ACTORS[target.kind].armor)));
			target.hp = Math.max(0, target.hp - dealt);
			target.hurtFor = ANIMATION_CLIPS.hit.duration;
			this.fx(target.x, `${dealt}`, target.team === 0 ? "#f6b59e" : "#f3dfb2", "hit", {
				actorId: target.id,
				actorKind: target.kind
			});
		}
		beginAttack(actor, target, multiplier = 1) {
			const def = ACTORS[actor.kind];
			const duration = def.heal ? .5 : multiplier > 1 ? .6 : ANIMATION_CLIPS.attack.duration;
			actor.velocity = 0;
			actor.timer = def.attackTime;
			actor.attackPose = actor.attackDuration = duration;
			actor.pendingAttack = {
				target: target?.id ?? null,
				remaining: duration * ATTACK_CONTACT,
				multiplier
			};
		}
		resolveAttack(actor) {
			const attack = actor.pendingAttack;
			actor.pendingAttack = null;
			const target = attack.target === null ? null : this.active.find((other) => other.id === attack.target);
			if (attack.target !== null && !target) return;
			const def = ACTORS[actor.kind];
			if (def.heal) {
				if (!target || target.team !== actor.team || Math.abs(target.x - actor.x) > def.range) return;
				const amount = Math.min(target.maxHP - target.hp, actor.heal);
				if (amount > 0) {
					target.hp += amount;
					this.fx(target.x, `+${amount}`, "#b7db9b", "heal", {
						actorId: target.id,
						actorKind: target.kind,
						followTarget: true
					});
					this.events.push({
						type: "sound",
						sound: "heal",
						at: this.seconds
					});
				}
				return;
			}
			const targetX = target?.x ?? (actor.team === 0 ? this.level.trackLength - 35 : 35);
			if (Math.abs(targetX - actor.x) - def.size / 2 - (target ? ACTORS[target.kind].size / 2 : 30) <= def.range + (attack.multiplier > 1 ? 20 : 8)) this.strike(actor, target, attack.multiplier);
		}
		moveTowards(actor, targetX, remaining, dt) {
			const speed = ACTORS[actor.kind].speed;
			const desired = Math.min(speed, Math.max(0, remaining) / .06);
			actor.velocity += (desired - actor.velocity) * -Math.expm1(-dt / .075);
			const distance = remaining < .05 ? Math.max(0, remaining) : Math.min(Math.max(0, remaining), actor.velocity * dt);
			actor.x += Math.sign(targetX - actor.x) * distance;
			actor.moving = distance > .001;
		}
		strike(attacker, target, multiplier = 1) {
			const def = ACTORS[attacker.kind];
			if (def.range > 60 && !def.heal && multiplier === 1) {
				if (this.projectiles.length < 100) this.projectiles.push({
					x: attacker.x,
					previousX: attacker.x,
					sourceX: attacker.x,
					sourceKind: attacker.kind,
					sourceId: attacker.id,
					target: target?.id ?? "castle",
					team: attacker.team,
					damage: attacker.damage,
					magic: !!def.magic,
					splash: def.splash || 0,
					speed: 250
				});
				this.events.push({
					type: "sound",
					sound: "hit"
				});
				return;
			}
			if (!target) {
				this.damageCastle(attacker.team, attacker.damage * multiplier);
				return;
			}
			for (const a of this.active.filter((a) => a.team !== attacker.team && (a.id === target.id || !!def.splash && Math.abs(a.x - target.x) <= def.splash))) this.damage(a, attacker.damage * multiplier, !!def.magic);
			this.events.push({
				type: "sound",
				sound: "hit"
			});
		}
		damageCastle(attackingTeam, amount) {
			if (attackingTeam === 0) this.enemyHP = Math.max(0, this.enemyHP - amount);
			else this.hp = Math.max(0, this.hp - amount);
			this.reinforceBoss();
			this.fx(attackingTeam === 0 ? this.level.trackLength - 35 : 35, `${amount}`, "#f3dfb2", "hit");
			this.events.push({
				type: "sound",
				sound: "hit"
			});
		}
		reinforceBoss() {
			if (castleUnderHalf(this.enemyHP, this.enemyMaxHP) && this.level.boss && !this.bossSpawned && this.active.filter((actor) => actor.team === 1).length < 12) {
				this.spawn(this.level.boss, 1);
				this.notify(`${ACTORS[this.level.boss].name} turun melindungi benteng!`);
			}
		}
		castleDefenseActive(team) {
			return castleUnderHalf(team === 0 ? this.hp : this.enemyHP, team === 0 ? this.maxHP : this.enemyMaxHP);
		}
		updateCastleDefenses(dt) {
			for (const [team, defense] of this.castleDefenses.entries()) {
				defense.cooldown = Math.max(0, defense.cooldown - dt);
				defense.recoil = Math.max(0, defense.recoil - dt);
				defense.targetId = null;
				if (!this.castleDefenseActive(team) || this.hp <= 0 || this.enemyHP <= 0) continue;
				const origin = castleMuzzleX(team, this.level.trackLength);
				const target = this.active.filter((actor) => actor.team !== team && Math.abs(actor.x - origin) <= CASTLE_DEFENSE.range).sort((a, b) => Math.abs(a.x - origin) - Math.abs(b.x - origin))[0];
				if (!target) continue;
				defense.targetId = target.id;
				if (defense.cooldown > 0 || this.projectiles.length >= 100) continue;
				this.projectiles.push({
					x: origin,
					previousX: origin,
					sourceX: origin,
					target: target.id,
					team,
					damage: CASTLE_DEFENSE.damage,
					magic: false,
					splash: 0,
					speed: CASTLE_DEFENSE.projectileSpeed,
					castle: true
				});
				defense.cooldown = CASTLE_DEFENSE.attackTime;
				defense.recoil = CASTLE_DEFENSE.recoilTime;
				this.events.push({
					type: "sound",
					sound: "hit"
				});
			}
		}
		advance(realSeconds) {
			if (this.paused || this.result) return;
			const elapsed = Math.min(.1, Math.max(0, realSeconds));
			if (this.quiz?.phase === "answering") {
				this.quiz.remaining = Math.max(0, this.quiz.remaining - Math.max(0, realSeconds));
				if (this.quiz.remaining <= 0) this.answer(-1);
			}
			this.accumulator += elapsed * (this.quiz ? .1 : this.speed);
			let steps = 0;
			while (this.accumulator + 1e-10 >= 1 / 60 && !this.result && steps++ < 13) {
				this.step(1 / 60);
				this.accumulator -= 1 / 60;
			}
		}
		get interpolation() {
			return this.result ? 1 : Math.max(0, Math.min(1, this.accumulator * 60));
		}
		step(dt) {
			this.seconds += dt;
			if (this.quizReward) {
				this.quizReward.life -= dt;
				if (this.quizReward.life <= 0) this.quizReward = null;
			}
			this.mana = Math.min(200, this.mana + 8 * dt);
			this.cooldowns = this.cooldowns.map((t) => Math.max(0, t - dt));
			this.fire = Math.max(0, this.fire - dt);
			this.heal = Math.max(0, this.heal - dt);
			this.quizCooldown = Math.max(0, this.quizCooldown - dt);
			this.messageTimer -= dt;
			if (this.messageTimer <= 0) this.message = "";
			this.effects.forEach((e) => e.life -= dt);
			this.effects = this.effects.filter((e) => e.life > 0);
			for (const effect of this.effects) {
				if (!effect.followTarget) continue;
				const target = this.actors.find((a) => a.id === effect.actorId);
				if (effect.kind === "heal" && (!target || target.hp <= 0)) {
					effect.life = 0;
					continue;
				}
				if (target) effect.x = target.x;
			}
			for (const strike of this.fireStrikes) {
				strike.remaining -= dt;
				if (strike.remaining > 1e-9) continue;
				const target = this.active.find((a) => a.id === strike.targetId && a.team === 1);
				if (target) {
					this.damage(target, 320, true);
					if (this.fireImpactReady) {
						this.fireImpactReady = false;
						this.fireImpactAt = this.seconds;
						this.events.push({
							type: "sound",
							sound: "explosion",
							at: this.seconds
						});
					}
				}
				for (const effect of this.effects) if (effect.kind === "meteor" && effect.actorId === strike.targetId) effect.followTarget = false;
			}
			this.fireStrikes = this.fireStrikes.filter((strike) => strike.remaining > 1e-9);
			if (!this.fireStrikes.length) this.fireImpactReady = false;
			this.reinforceBoss();
			const current = this.level.waves[this.wave];
			if (!current || this.spawnIndex >= current.enemies.length) {
				if (!this.active.some((a) => a.team === 1) && this.wave < this.level.waves.length - 1) {
					if (this.nextWave < 0) {
						this.nextWave = 5;
						this.notify("Gelombang berikutnya dalam 5 detik. Dorong pasukan menuju benteng lawan!");
					}
					this.nextWave -= dt;
					if (this.nextWave <= 0) {
						this.wave++;
						this.spawnIndex = 0;
						this.spawnTimer = 0;
						this.nextWave = -1;
						this.notify(`Gelombang ${this.wave + 1} dimulai!`);
					}
				}
			}
			const wave = this.level.waves[this.wave];
			if (wave && this.spawnIndex < wave.enemies.length) {
				this.spawnTimer -= dt;
				if (this.spawnTimer <= 0 && this.active.filter((a) => a.team === 1).length < (this.level.boss && !this.bossSpawned ? 11 : 12)) {
					const id = wave.enemies[this.spawnIndex++];
					if (!(id === this.level.boss && this.bossSpawned)) {
						this.spawn(id, 1);
						this.spawnTimer = wave.interval;
						if (ACTORS[id].boss) this.notify(`${ACTORS[id].name} tiba. Waspadai persiapan serangannya!`);
					}
				}
			}
			for (const a of this.actors) {
				a.previousX = a.x;
				a.age += dt;
				a.previousTravelDistance = a.travelDistance;
				a.previousWalkBlend = a.walkBlend;
				a.moving = false;
				if (a.hp <= 0) {
					a.pendingAttack = null;
					a.deadFor += dt;
					continue;
				}
				const def = ACTORS[a.kind];
				a.timer -= dt;
				a.attackPose = Math.max(0, a.attackPose - dt);
				a.hurtFor = Math.max(0, a.hurtFor - dt);
				if (a.pendingAttack) {
					a.pendingAttack.remaining -= dt;
					if (a.pendingAttack.remaining <= 1e-9) this.resolveAttack(a);
					continue;
				}
				if (a.attackPose > a.attackDuration * .28) continue;
				const target = this.active.filter((other) => other.team !== a.team).sort((b, c) => Math.abs(b.x - a.x) - Math.abs(c.x - a.x))[0];
				const targetX = target?.x ?? (a.team === 0 ? this.level.trackLength - 35 : 35);
				const gap = Math.abs(targetX - a.x) - def.size / 2 - (target ? ACTORS[target.kind].size / 2 : 30);
				if (def.heal) {
					const injured = this.active.filter((other) => other.team === a.team && other.id !== a.id && other.hp < other.maxHP && Math.abs(other.x - a.x) <= def.range).sort((b, c) => b.hp / b.maxHP - c.hp / c.maxHP)[0];
					if (injured && a.timer <= 0) {
						this.beginAttack(a, injured);
						continue;
					}
					if (gap > 80) this.moveTowards(a, targetX, gap - 80, dt);
					else a.velocity = 0;
					continue;
				}
				if (def.boss) {
					a.specialTimer -= dt;
					if (a.specialTimer <= 0 && a.telegraph <= 0 && gap <= def.range + 20) {
						a.telegraph = 1;
						a.specialTimer = 11;
					}
					if (a.telegraph > 0) {
						a.telegraph -= dt;
						if (a.telegraph <= 0) this.beginAttack(a, target, 2);
						continue;
					}
				}
				if (gap <= def.range) {
					a.velocity = 0;
					if (a.timer <= 0) this.beginAttack(a, target);
				} else this.moveTowards(a, targetX, gap - def.range, dt);
			}
			for (const actor of this.actors) {
				actor.travelDistance += Math.abs(actor.x - actor.previousX);
				actor.walkBlend += ((actor.moving ? 1 : 0) - actor.walkBlend) * -Math.expm1(-dt / .09);
				if (actor.walkBlend < .002) actor.walkBlend = 0;
			}
			this.actors = this.actors.filter((a) => a.deadFor < ANIMATION_CLIPS.death.duration);
			this.updateCastleDefenses(dt);
			this.projectiles = this.projectiles.filter((p) => {
				p.previousX = p.x;
				if (p.target === "castle") {
					const targetX = p.team === 0 ? this.level.trackLength - 35 : 35;
					const distance = targetX - p.x;
					p.x += Math.sign(distance) * Math.min(Math.abs(distance), p.speed * dt);
					if (Math.abs(targetX - p.x) < 3) {
						this.damageCastle(p.team, p.damage);
						return false;
					}
					return true;
				}
				const target = this.actors.find((a) => a.id === p.target && a.hp > 0);
				if (!target) return false;
				const distance = target.x - p.x;
				p.x += Math.sign(distance) * Math.min(Math.abs(distance), p.speed * dt);
				if (Math.abs(target.x - p.x) < 3) {
					for (const a of this.active.filter((a) => a.team !== p.team && (a.id === target.id || p.splash > 0 && Math.abs(a.x - target.x) <= p.splash))) this.damage(a, p.damage, p.magic);
					return false;
				}
				return true;
			});
			if (this.hp <= 0) this.finish(false);
			else if (this.enemyHP <= 0) this.finish(true);
		}
		finish(won) {
			if (this.result) return;
			this.quiz = null;
			this.result = {
				id: this.battleId,
				level: this.level.id,
				won,
				stars: won ? starCount(this.hp / this.maxHP) : 0,
				seconds: this.seconds,
				hpRatio: this.hp / this.maxHP,
				summoned: this.summoned,
				questions: this.questions,
				correct: this.correct
			};
			this.events.push({
				type: "sound",
				sound: won ? "win" : "lose"
			}, {
				type: "result",
				result: this.result
			});
		}
		snapshot() {
			const boss = this.active.find((a) => ACTORS[a.kind].boss);
			return {
				mana: this.mana,
				hp: this.hp,
				maxHP: this.maxHP,
				enemyHP: this.enemyHP,
				enemyMaxHP: this.enemyMaxHP,
				wave: Math.max(1, this.wave + 1),
				waveCount: this.level.waves.length,
				nextWave: this.nextWave,
				units: this.active.filter((a) => a.team === 0).length,
				cooldowns: [...this.cooldowns],
				fire: this.fire,
				heal: this.heal,
				quizCooldown: this.quizCooldown,
				repairs: this.repairs,
				quiz: this.quiz ? { ...this.quiz } : null,
				quizReward: this.quizReward ? { ...this.quizReward } : null,
				paused: this.paused,
				speed: this.speed,
				seconds: this.seconds,
				message: this.message,
				result: this.result,
				summoned: this.summoned,
				bossHP: boss?.hp,
				bossMaxHP: boss?.maxHP,
				bossName: boss ? ACTORS[boss.kind].name : void 0
			};
		}
	};
	// src/game/visual-motion.js
	var approach = (value, target, elapsed, duration) => value + (target - value) * -Math.expm1(-Math.max(0, elapsed) / duration);
	function approachAngle(value, target, elapsed) {
		return value + Math.atan2(Math.sin(target - value), Math.cos(target - value)) * -Math.expm1(-Math.max(0, elapsed) / .08);
	}
	function updateHealth(visual, target, elapsed, reducedMotion) {
		if (target < visual.target) visual.delay = .12;
		if (target > visual.target) visual.trail = target;
		visual.target = target;
		visual.delay = Math.max(0, visual.delay - elapsed);
		visual.fill = reducedMotion ? target : approach(visual.fill, target, elapsed, .07);
		if (!visual.delay) visual.trail = reducedMotion ? target : approach(visual.trail, target, elapsed, .18);
		return visual;
	}
	// src/game/camera.js
	var clamp$1 = (value, min, max) => Math.max(min, Math.min(max, value));
	var actorX = (engine, actor) => (actor.previousX ?? actor.x) + (actor.x - (actor.previousX ?? actor.x)) * engine.interpolation;
	function dampCamera(position, velocity, target, elapsed, reducedMotion = false) {
		if (elapsed <= 0) return {
			position,
			velocity
		};
		const omega = reducedMotion ? 12 : 6;
		const decay = Math.exp(-omega * elapsed);
		const change = position - target;
		const impulse = (velocity + omega * change) * elapsed;
		const next = target + (change + impulse) * decay;
		const maxSpeed = reducedMotion ? 220 : 360;
		return {
			position: position + clamp$1(next - position, -maxSpeed * elapsed, maxSpeed * elapsed),
			velocity: clamp$1((velocity - omega * impulse) * decay, -maxSpeed, maxSpeed)
		};
	}
	var BattleCamera = class {
		velocity = 0;
		target = null;
		lastPosition = 0;
		leader = null;
		tracking = false;
		grace = 0;
		manual = false;
		drifting = false;
		update(engine, elapsed, reducedMotion) {
			if (engine.paused || engine.result || elapsed <= 0) return;
			const dt = Math.min(.1, elapsed);
			const limit = engine.level.trackLength - 480;
			if (this.target === null || Math.abs(engine.camera - this.lastPosition) > .01) {
				this.target = engine.camera;
				this.velocity = 0;
			}
			const direction = engine.cameraInput || 0;
			if (engine.cameraDragging || direction || engine.seconds < engine.manualCameraUntil) {
				this.manual = true;
				this.tracking = false;
				if (engine.cameraDragging) {
					this.velocity = 0;
					this.drifting = false;
				} else if (direction) {
					this.velocity += (direction * (reducedMotion ? 180 : 300) - this.velocity) * -Math.expm1(-dt / .12);
					engine.camera += this.velocity * dt;
					engine.manualCameraUntil = engine.seconds + 3;
					this.drifting = true;
				} else {
					if (engine.cameraImpulse !== void 0) {
						this.velocity = reducedMotion ? 0 : clamp$1(engine.cameraImpulse, -260, 260);
						engine.cameraImpulse = void 0;
						this.drifting = true;
					}
					if (this.drifting) {
						const decay = Math.exp(-dt / (reducedMotion ? .06 : .16));
						engine.camera += this.velocity * (reducedMotion ? .06 : .16) * (1 - decay);
						this.velocity *= decay;
						if (Math.abs(this.velocity) < .2) this.velocity = 0;
					}
				}
				this.target = engine.camera;
			} else {
				if (this.manual) {
					this.manual = false;
					this.target = engine.camera;
					this.velocity = 0;
					this.grace = .6;
					this.leader = null;
				}
				this.grace = Math.max(0, this.grace - dt);
				const allies = engine.active.filter((actor) => actor.team === 0);
				const front = allies.reduce((best, actor) => !best || actor.x > best.x ? actor : best, null);
				const leader = allies.find((actor) => actor.id === this.leader);
				if (this.leader !== null && !leader) {
					this.tracking = false;
					this.target = engine.camera;
					this.grace = .9;
					this.leader = null;
				}
				if (this.grace <= 0 && front) {
					const focus = leader && front.x < leader.x + 16 ? leader : front;
					this.leader = focus.id;
					if (actorX(engine, focus) > engine.camera + 270 || engine.camera > 1 && actorX(engine, focus) < engine.camera + 120) this.tracking = true;
					if (this.tracking) this.target = clamp$1(actorX(engine, focus) - 230, 0, limit);
				} else if (this.grace <= 0 && !front) {
					const threat = engine.active.filter((actor) => actor.team === 1).reduce((best, actor) => !best || actor.x < best.x ? actor : best, null);
					if (threat && threat.x < engine.camera + 140) this.target = clamp$1(threat.x - 190, 0, limit);
				}
				if (reducedMotion && Math.abs(this.target - engine.camera) > 16) {
					engine.camera = this.target - Math.sign(this.target - engine.camera) * 16;
					this.velocity = 0;
				}
				const next = dampCamera(engine.camera, this.velocity, this.target, dt, reducedMotion);
				engine.camera = next.position;
				this.velocity = next.velocity;
			}
			engine.camera = clamp$1(engine.camera, 0, limit);
			if (engine.camera === 0 && this.velocity < 0 || engine.camera === limit && this.velocity > 0) this.velocity = 0;
			this.lastPosition = engine.camera;
		}
	};
	// src/game/castle-crossbow.js
	var castleMountY = (canvasHeight) => 360 - Math.min(215, canvasHeight * .8) * .86 + Math.max(0, 280 - canvasHeight) * .18;
	function drawCastleCrossbow(ctx, x, y, { team, active, target, recoil, reducedMotion, activation = Number(active), angle: aim }) {
		ctx.save();
		ctx.translate(x, y);
		ctx.fillStyle = "#172331";
		ctx.fillRect(-18, 9, 36, 10);
		ctx.fillStyle = "#617b8b";
		ctx.fillRect(-15, 10, 30, 5);
		ctx.fillStyle = "#253444";
		ctx.fillRect(-6, -4, 12, 15);
		ctx.fillStyle = team === 0 ? "#e2c278" : "#a8b081";
		ctx.fillRect(-4, 0, 8, 8);
		const angle = aim ?? (target ? Math.atan2(target.y - y, target.x - x) : team === 0 ? 0 : Math.PI);
		ctx.rotate(angle);
		if (!reducedMotion) ctx.translate(-4 * recoil / CASTLE_DEFENSE.recoilTime, 0);
		ctx.fillStyle = "#172331";
		ctx.fillRect(-26, -5, 48, 10);
		ctx.fillStyle = "#604738";
		ctx.fillRect(-24, -3, 44, 6);
		ctx.fillStyle = "#c09b4e";
		ctx.fillRect(-22, -3, 9, 6);
		const spread = 12 + 6 * activation;
		ctx.strokeStyle = "#172331";
		ctx.lineWidth = 8;
		ctx.beginPath();
		ctx.moveTo(5, -spread);
		ctx.lineTo(13, -spread + 5);
		ctx.lineTo(19, 0);
		ctx.lineTo(13, spread - 5);
		ctx.lineTo(5, spread);
		ctx.stroke();
		ctx.strokeStyle = "#c5d3cf";
		ctx.lineWidth = 4;
		ctx.stroke();
		ctx.strokeStyle = "#efdfb0";
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.moveTo(5, -spread);
		ctx.lineTo(3 - 16 * activation, 0);
		ctx.lineTo(5, spread);
		ctx.stroke();
		if (active) {
			ctx.fillStyle = "#efdfb0";
			ctx.fillRect(-14, -1, 36, 2);
			ctx.fillStyle = "#c5d3cf";
			ctx.beginPath();
			ctx.moveTo(28, 0);
			ctx.lineTo(20, -4);
			ctx.lineTo(20, 4);
			ctx.fill();
		}
		ctx.fillStyle = active ? "#e2c278" : "#783740";
		ctx.fillRect(-6, -4, 6, 8);
		ctx.restore();
	}
	// src/game/arena-layout.js
	var arenaOffsetY = (height) => height - 432 + Math.min(60, Math.max(0, 360 - height));
	var arenaSkyTop = (height) => -arenaOffsetY(height);
	var castleHeight = (height) => Math.min(215, height * .8);
	var castleTopY = (height) => 360 - castleHeight(height);
	function castleCameraInset(height, sprites) {
		const size = castleHeight(height);
		const halfWidth = Math.max(...sprites.map((sprite) => sprite ? Math.max(...sprite.frames.map((frame) => frame.width)) * size / sprite.frames[0].height / 2 : 65 * size / 210));
		return Math.max(0, halfWidth + 16 - 60);
	}
	var cameraPanScale = (trackLength, inset) => 1 + inset / (trackLength - 480);
	var arenaViewCamera = (camera, trackLength, inset) => camera * cameraPanScale(trackLength, inset) - inset / 2;
	// src/game/healing-effect.js
	var clamp = (value) => Math.max(0, Math.min(1, value));
	var smooth = (value) => value * value * (3 - 2 * value);
	function healingPose(age, actorHeight, reducedMotion = false) {
		const progress = clamp(age);
		return {
			opacity: (.65 + .35 * smooth(clamp(progress / .08))) * (1 - smooth(clamp((progress - .35) / .65))),
			height: reducedMotion ? 76 : Math.min(110, Math.max(88, actorHeight + 32)),
			ringRadius: reducedMotion ? 26 : 24 + 16 * smooth(clamp(progress / .55)),
			rise: reducedMotion ? 0 : 18 * smooth(progress)
		};
	}
	function cross(ctx, x, y, size) {
		ctx.fillStyle = "#16372b";
		ctx.fillRect(x - size / 6 - 2, y - size / 2 - 2, size / 3 + 4, size + 4);
		ctx.fillRect(x - size / 2 - 2, y - size / 6 - 2, size + 4, size / 3 + 4);
		ctx.fillStyle = "#d9ffc1";
		ctx.fillRect(x - size / 6, y - size / 2, size / 3, size);
		ctx.fillRect(x - size / 2, y - size / 6, size, size / 3);
	}
	function drawHealing(ctx, sprite, text, age, x, baseline, actorHeight, skyTop, reducedMotion, seed = 0) {
		const pose = healingPose(age, actorHeight, reducedMotion);
		if (pose.opacity <= 0) return;
		ctx.save();
		ctx.globalAlpha = pose.opacity * .8;
		ctx.strokeStyle = "#99e9ad";
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.ellipse(x, baseline + 1, pose.ringRadius, 7, 0, 0, Math.PI * 2);
		ctx.stroke();
		if (sprite) drawSprite(ctx, sprite, 0, x, baseline + 4, pose.height);
		ctx.globalAlpha = pose.opacity;
		cross(ctx, x + 23, baseline - Math.min(actorHeight * .65, 52), 22);
		if (!reducedMotion) for (let i = 0; i < 3; i++) {
			const t = (age - i * .12) / .65;
			if (t <= 0 || t >= 1) continue;
			ctx.globalAlpha = pose.opacity * Math.sin(t * Math.PI);
			cross(ctx, x + (i - 1) * 21, baseline - 12 - 38 * smooth(t), 12);
		}
		ctx.globalAlpha = pose.opacity;
		ctx.font = "600 20px \"Work Sans\", sans-serif";
		ctx.textAlign = "center";
		ctx.textBaseline = "alphabetic";
		const halfWidth = ctx.measureText(text).width / 2 + 4;
		const labelX = Math.max(halfWidth, Math.min(960 - halfWidth, x + (seed % 3 - 1) * 14));
		const labelY = Math.max(skyTop + 22, baseline - actorHeight - 17 - pose.rise - seed % 3 * 10);
		ctx.strokeStyle = "#102c23";
		ctx.lineWidth = 4;
		ctx.strokeText(text, labelX, labelY);
		ctx.fillStyle = "#d9ffc1";
		ctx.fillText(text, labelX, labelY);
		ctx.restore();
	}
	// src/game/renderer.js
	var Renderer = class {
		canvas;
		sprites = /* @__PURE__ */ new Map();
		failures = [];
		ctx;
		previousSeconds = null;
		height = 432;
		resolution = 2;
		camera = new BattleCamera();
		cameraPanScale = 1;
		actorVisuals = /* @__PURE__ */ new Map();
		castleVisuals = [0, 1].map((team) => ({
			frame: 0,
			from: 0,
			time: 1,
			active: 0,
			angle: team ? Math.PI : 0
		}));
		constructor(canvas) {
			this.canvas = canvas;
			canvas.width = 960 * this.resolution;
			canvas.height = this.height * this.resolution;
			this.ctx = canvas.getContext("2d");
			this.ctx.imageSmoothingEnabled = false;
		}
		resize(width, height) {
			if (width <= 0 || height <= 0) return;
			const nextHeight = Math.max(160, Math.min(600, Math.round(960 * height / width)));
			this.height = nextHeight;
			if (this.canvas.height !== nextHeight * this.resolution) this.canvas.height = nextHeight * this.resolution;
		}
		async load(engine, progress) {
			const ids = [.../* @__PURE__ */ new Set([...engine.deck, ...engine.level.waves.flatMap((w) => w.enemies)])];
			const items = [
				{
					url: levelBackground(engine.level.id),
					columns: 1,
					key: "background"
				},
				...CASTLES.map((url, i) => ({
					url,
					columns: 3,
					key: `castle${i}`
				})),
				...Object.entries(VFX).map(([key, url]) => ({
					url,
					columns: 1,
					key
				})),
				...ids.map((id) => ({
					url: ACTORS[id].asset,
					columns: frameCount(id),
					key: id
				}))
			];
			let complete = 0;
			this.failures = [];
			await Promise.all(items.map(async (item) => {
				try {
					this.sprites.set(item.key, await loadSprite(item.url, item.columns));
				} catch {
					this.failures.push(item.url);
				}
				progress(++complete / items.length);
			}));
			const warmCanvas = document.createElement("canvas");
			warmCanvas.width = 960;
			warmCanvas.height = 432;
			const warmContext = warmCanvas.getContext("2d");
			warmContext.imageSmoothingEnabled = false;
			for (const id of ids) {
				const sprite = this.sprites.get(id);
				if (sprite) drawSprite(warmContext, sprite, 0, 480, 400, Math.min(ACTORS[id].size * 2, this.height * .6), false, {
					rotation: 0,
					scaleX: 1,
					scaleY: 1,
					brightness: 1.3,
					layers: [{
						frame: 0,
						weight: .5
					}, {
						frame: 3,
						weight: .5
					}]
				});
			}
			warmContext.getImageData(480, 370, 1, 1);
			warmCanvas.width = warmCanvas.height = 0;
		}
		render(engine, reducedMotion, realSeconds) {
			const c = this.ctx, alpha = engine.interpolation;
			const renderSeconds = engine.seconds + alpha / 60;
			c.setTransform(this.resolution, 0, 0, this.resolution, 0, 0);
			c.globalAlpha = 1;
			c.fillStyle = "#27332c";
			c.fillRect(0, 0, 960, this.height);
			const shake = fireImpactShake(renderSeconds, engine.fireImpactAt, reducedMotion || !!engine.result);
			c.translate(shake.x, arenaOffsetY(this.height) + shake.y);
			c.imageSmoothingEnabled = false;
			const elapsed = this.previousSeconds === null ? 0 : Math.max(0, renderSeconds - this.previousSeconds);
			this.previousSeconds = renderSeconds;
			const visualElapsed = engine.paused ? 0 : Math.min(.1, realSeconds ?? elapsed);
			const partialStep = engine.result ? 0 : alpha / 60;
			this.camera.update(engine, realSeconds ?? elapsed, reducedMotion);
			const bg = this.sprites.get("background");
			if (bg) {
				const laneBaseline = engine.level.id === 3 ? .76 : engine.level.id === 5 ? .76 : .82;
				const drawHeight = Math.max(432, this.height);
				const drawWidth = Math.max(1100, drawHeight * bg.image.width / bg.image.height);
				c.drawImage(bg.image, -engine.camera * .08, 345 - drawHeight * laneBaseline, drawWidth, drawHeight);
			} else {
				c.fillStyle = "#506c79";
				c.fillRect(0, 0, 960, 432);
				c.fillStyle = "#314a3b";
				c.fillRect(0, 260, 960, 172);
			}
			if (!bg) {
				c.fillStyle = "#81704b";
				c.fillRect(0, 330, 960, 102);
			}
			if (engine.level.id >= 4 && engine.level.id <= 6) {
				c.fillStyle = "#4e563b22";
				c.fillRect(0, 0, 960, 432);
			}
			const inset = castleCameraInset(this.height, [this.sprites.get("castle0"), this.sprites.get("castle1")]);
			this.cameraPanScale = cameraPanScale(engine.level.trackLength, inset);
			const viewCamera = arenaViewCamera(engine.camera, engine.level.trackLength, inset);
			const sx = (x) => (x - viewCamera) * 2;
			for (const team of [0, 1]) {
				const x = sx(team === 0 ? 30 : engine.level.trackLength - 30), sprite = this.sprites.get(`castle${team}`);
				const ratio = team === 0 ? engine.hp / engine.maxHP : engine.enemyHP / engine.enemyMaxHP;
				const visual = this.castleVisuals[team];
				const frame = ratio > .65 ? 0 : ratio > .3 ? 1 : 2;
				if (visual.frame !== frame) {
					visual.from = visual.frame;
					visual.frame = frame;
					visual.time = 0;
				}
				visual.time = Math.min(1, visual.time + visualElapsed / .18);
				if (sprite) drawSprite(c, sprite, frame, x, 360, castleHeight(this.height), false, {
					rotation: 0,
					scaleX: 1,
					scaleY: 1,
					brightness: 1,
					layers: frameLayers(visual.from, frame, reducedMotion ? 1 : visual.time)
				});
				else {
					c.fillStyle = team ? "#533d44" : "#7c7764";
					const size = castleHeight(this.height), width = 130 * size / 210;
					c.fillRect(x - width / 2, 360 - size, width, size);
				}
				c.fillStyle = team ? "#ae6d72" : "#d5bd7b";
				c.fillRect(x - 40, 365, 80, 2);
				if (ratio > 0) {
					const defense = engine.castleDefenses[team];
					const target = engine.active.find((actor) => actor.id === defense.targetId);
					const active = engine.castleDefenseActive(team);
					visual.active = reducedMotion ? Number(active) : approach(visual.active, Number(active), visualElapsed, .09);
					const targetPoint = target ? {
						x: sx(interpolatedX(target, alpha)),
						y: 345 + target.id % 3 * 5 - Math.min(ACTORS[target.kind].size * 2, this.height * .6) * .55
					} : null;
					const aim = targetPoint ? Math.atan2(targetPoint.y - castleMountY(this.height), targetPoint.x - sx(castleMuzzleX(team, engine.level.trackLength))) : team ? Math.PI : 0;
					visual.angle = reducedMotion ? aim : approachAngle(visual.angle, aim, visualElapsed);
					drawCastleCrossbow(c, sx(castleMuzzleX(team, engine.level.trackLength)), castleMountY(this.height), {
						team,
						active,
						activation: visual.active,
						angle: visual.angle,
						target: targetPoint,
						recoil: Math.max(0, defense.recoil - partialStep),
						reducedMotion
					});
				}
			}
			if (engine.quizReward?.kind === "repair") drawCastleRepair(c, sx(30), castleTopY(this.height), castleHeight(this.height), engine.quizReward.life, reducedMotion);
			for (const a of engine.actors) {
				const def = ACTORS[a.kind], x = sx(interpolatedX(a, alpha));
				if (x < -120 || x > 1080) continue;
				const baseline = 345 + a.id % 3 * 5;
				const actorHeight = Math.min(def.size * 2, this.height * .6);
				const sprite = this.sprites.get(a.kind);
				let visual = this.actorVisuals.get(a.id);
				if (!visual) {
					const ratio = a.hp / a.maxHP;
					visual = {
						fill: ratio,
						trail: ratio,
						target: ratio,
						delay: 0
					};
					this.actorVisuals.set(a.id, visual);
				}
				updateHealth(visual, a.hp / a.maxHP, visualElapsed, reducedMotion);
				const pose = actorPose({
					...a,
					gaitScale: actorHeight / (def.size * 2),
					walkBlend: a.previousWalkBlend + (a.walkBlend - a.previousWalkBlend) * alpha,
					travelDistance: a.previousTravelDistance + (a.travelDistance - a.previousTravelDistance) * alpha
				}, renderSeconds, sprite?.frames.length || frameCount(a.kind), reducedMotion, partialStep);
				c.globalAlpha = pose.opacity;
				c.fillStyle = "#14231c66";
				c.beginPath();
				c.ellipse(x, baseline + 2, def.size * .65, 5, 0, 0, Math.PI * 2);
				c.fill();
				if (sprite) drawSprite(c, sprite, pose.frame, x + pose.offsetX, baseline + pose.offsetY, actorHeight, a.team === 1, pose);
				else {
					c.fillStyle = a.team === 0 ? "#dcc483" : "#bb7771";
					c.fillRect(x - def.size / 2, baseline - actorHeight, def.size, actorHeight);
				}
				c.globalAlpha = 1;
				if (a.hp <= 0 && !reducedMotion) {
					const poof = this.sprites.get("poof");
					if (poof) {
						c.globalAlpha = pose.opacity * .45;
						drawSprite(c, poof, 0, x, baseline + 2, 10 + 20 * (1 - (1 - pose.progress) ** 2));
						c.globalAlpha = 1;
					}
				}
				if (a.hp > 0) {
					const width = def.boss ? 76 : 38, y = baseline - actorHeight - 10;
					c.fillStyle = "#17241f";
					c.fillRect(x - width / 2 - 1, y - 1, width + 2, 6);
					c.fillStyle = "#edb870";
					c.fillRect(x - width / 2, y, width * Math.max(visual.fill, visual.trail), 4);
					c.fillStyle = a.team === 0 ? "#a8c477" : "#cc7b65";
					c.fillRect(x - width / 2, y, width * visual.fill, 4);
					if (a.telegraph > 0) {
						c.strokeStyle = "#f2bd6b";
						c.lineWidth = 3;
						c.strokeRect(x - def.size, baseline - actorHeight - 4, def.size * 2, actorHeight + 7);
						c.font = "bold 14px sans-serif";
						c.textAlign = "center";
						c.fillStyle = "#fff0c4";
						c.fillText("SERANGAN AREA", x, y - 8);
						c.fillStyle = "#edb870";
						c.fillRect(x - width / 2, y + 7, width * Math.max(0, Math.min(1, 1 - a.telegraph + partialStep)), 2);
					}
				}
			}
			const livingIds = new Set(engine.actors.map((actor) => actor.id));
			for (const id of this.actorVisuals.keys()) if (!livingIds.has(id)) this.actorVisuals.delete(id);
			for (const p of engine.projectiles) {
				const projectile = this.sprites.get(p.magic ? "magic" : "arrow");
				const projectileX = interpolatedX(p, alpha);
				if (projectile && p.castle) {
					const target = engine.active.find((actor) => actor.id === p.target);
					if (!target) continue;
					const sourceY = castleMountY(this.height);
					const targetY = 345 + target.id % 3 * 5 - Math.min(ACTORS[target.kind].size * 2, this.height * .6) * .55;
					const targetX = interpolatedX(target, alpha);
					const distance = targetX - p.sourceX;
					const progress = Math.abs(distance) < 1 ? 1 : Math.max(0, Math.min(1, (projectileX - p.sourceX) / distance));
					c.save();
					c.translate(sx(projectileX), sourceY + (targetY - sourceY) * progress);
					c.rotate(Math.atan2(targetY - sourceY, sx(targetX) - sx(p.sourceX)));
					drawSprite(c, projectile, 0, 0, 3, 6);
					c.restore();
					continue;
				}
				if (projectile) {
					const target = engine.actors.find((actor) => actor.id === p.target);
					const sourceHeight = Math.min((ACTORS[p.sourceKind]?.size ?? 28) * 2, this.height * .6);
					const sourceY = 345 + (p.sourceId ?? 0) % 3 * 5 - sourceHeight * .6;
					const targetX = target ? interpolatedX(target, alpha) : p.team === 0 ? engine.level.trackLength - 35 : 35;
					const targetY = target ? 345 + target.id % 3 * 5 - Math.min(ACTORS[target.kind].size * 2, this.height * .6) * .55 : 280;
					const origin = p.sourceX ?? projectileX;
					const distance = targetX - origin;
					const progress = Math.abs(distance) < 1 ? 1 : Math.max(0, Math.min(1, (projectileX - origin) / distance));
					const arc = p.magic ? 0 : Math.min(22, Math.abs(distance) * .12);
					const y = sourceY + (targetY - sourceY) * progress - Math.sin(progress * Math.PI) * arc;
					c.save();
					c.translate(sx(projectileX), y);
					if (p.magic) {
						c.globalAlpha = reducedMotion ? 0 : .3;
						drawSprite(c, projectile, 0, (p.team ? 1 : -1) * 9, 6, 9, p.team === 1);
						c.globalAlpha = 1;
					} else {
						const slope = targetY - sourceY - Math.cos(progress * Math.PI) * arc * Math.PI;
						c.rotate(Math.atan2(slope, distance * 2));
					}
					drawSprite(c, projectile, 0, 0, p.magic ? 6 : 3, p.magic ? 13 : 5, p.magic && p.team === 1);
					c.restore();
					continue;
				}
				c.fillStyle = p.magic ? "#c1b5e5" : "#f8df9e";
				const x = sx(projectileX);
				if (p.magic) {
					c.beginPath();
					c.arc(x, 300, 4, 0, Math.PI * 2);
					c.fill();
				} else c.fillRect(x - 8, 303, 16, 2);
			}
			c.textAlign = "center";
			c.font = "bold 16px sans-serif";
			for (const e of engine.effects) {
				const x = sx(e.x);
				const pose = effectPose(e, partialStep, reducedMotion);
				const actorHeight = e.actorKind ? Math.min(ACTORS[e.actorKind].size * 2, this.height * .6) : 70;
				const baseline = 345 + (e.actorId ?? 0) % 3 * 5;
				const impactY = baseline - actorHeight * .45;
				if (e.kind === "heal") {
					drawHealing(c, this.sprites.get("heal"), e.text, pose.age, x, baseline, actorHeight, arenaSkyTop(this.height), reducedMotion, e.actorId ?? e.id ?? 0);
					continue;
				}
				if (e.kind === "meteor") {
					const skyTop = arenaSkyTop(this.height);
					drawFireRain(c, this.sprites.get("meteor"), this.sprites.get("hit"), pose.age, x, baseline - 4, skyTop, reducedMotion, e.actorId ?? e.id ?? 0, castleTopY(this.height));
					continue;
				}
				c.globalAlpha = pose.opacity;
				c.fillStyle = e.color;
				const effect = this.sprites.get(e.kind);
				const age = pose.age;
				if (effect && (!reducedMotion || e.kind === "hit") && (e.kind !== "hit" || age < .16)) {
					if (e.kind === "hit") c.globalAlpha = (1 - age / .16) * (reducedMotion ? .5 : 1);
					const height = reducedMotion ? 18 : 12 + 12 * Math.min(1, age / .12);
					drawSprite(c, effect, 0, x, impactY + height / 2, height);
				}
				c.globalAlpha = pose.opacity;
				c.strokeStyle = "#17201b";
				c.lineWidth = 3;
				const lane = (e.id ?? 1) % 3;
				const y = baseline - actorHeight - 14 - pose.rise - lane * 8;
				c.strokeText(e.text, x + (lane - 1) * 7, y);
				c.fillText(e.text, x + (lane - 1) * 7, y);
			}
			c.globalAlpha = 1;
		}
	};
	// src/ui/pixel-icons.js
	var PIXEL_ICONS = {
		menu: "M4 6h16M4 12h16M4 18h16",
		sword: "M6 18 18 6V2h-4L2 14M4 12l8 8M4 20l-2 2",
		shield: "M4 4h16v10l-2 4-6 4-6-4-2-4ZM12 6v12",
		crown: "M4 20V8h4v4h2V4h4v8h2V8h4v12ZM10 20v-4h4v4",
		coin: "M8 2h8l6 6v8l-6 6H8l-6-6V8ZM10 6h4v12h-4M8 10h8",
		star: "M10 2h4v6h6v4h-4v4h2v6l-6-4-6 4v-6h2v-4H4V8h6Z",
		lock: "M4 10h16v12H4ZM8 10V4h8v6M12 14v4",
		arrow: "M2 12h20M16 6h2v2h2v2h2v4h-2v2h-2v2h-2",
		back: "M22 12H2M8 6H6v2H4v2H2v4h2v2h2v2h2",
		close: "M4 4l16 16M4 20 20 4",
		pause: "M6 4h4v16H6ZM14 4h4v16h-4Z",
		play: "M6 2h2v2h4v4h4v2h4v4h-4v2h-4v4H8v2H6Z",
		sound: "M2 8h6l6-6v20l-6-6H2ZM18 8h2v8h-2M20 4h2v16h-2",
		mute: "M2 8h6l6-6v20l-6-6H2ZM18 10l4 4M18 14l4-4",
		settings: "M2 6h4m4 0h12M6 4h4v4H6ZM2 12h12m4 0h4M14 10h4v4h-4ZM2 18h6m4 0h10M8 16h4v4H8Z",
		heal: "M8 2h8v6h6v8h-6v6H8v-6H2V8h6Z",
		fire: "M12 2h2v6h4v4h2v6l-4 4H8l-4-4v-6h2V8h2v6h4ZM10 18h4v-4h-4Z",
		book: "M12 6 8 4H2v16h6l4 2 4-2h6V4h-6ZM12 6v16M6 8h2M16 8h2",
		flag: "M4 22V2h16v12H4M8 4v8",
		expand: "M8 2H2v6M16 2h6v6M2 16v6h6M22 16v6h-6",
		collapse: "M2 8h6V2M16 2v6h6M8 22v-6H2M22 16h-6v6",
		check: "M2 12h2v2h2v2h4v-2h2v-2h2v-2h2V8h2V6h2V4h2",
		download: "M12 2v14m-6-6 6 6 6-6M4 18v4h16v-4",
		rotate: "M6 8h14v12H6ZM10 16h6M2 10V4h6M2 4l4 4M22 14v-4"
	};
	// src/ui/motion.js
	var activeTransition;
	var pointer;
	var rememberPointer = (event) => {
		pointer = {
			x: event.clientX,
			y: event.clientY
		};
	};
	document.addEventListener("pointermove", rememberPointer, { passive: true });
	document.addEventListener("pointerdown", rememberPointer, { passive: true });
	document.addEventListener("pointerleave", () => {
		pointer = null;
	});
	var systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
	systemMotion.addEventListener("change", () => {
		if (systemMotion.matches) activeTransition?.skipTransition();
	});
	var reducedMotion = (setting = false) => setting || systemMotion.matches;
	function transitionUI(update, root, setting = false, duration = 150) {
		activeTransition?.skipTransition();
		if (reducedMotion(setting) || document.hidden) {
			update();
			return;
		}
		if (!document.startViewTransition) {
			update();
			root.querySelector(".modal-shade, .page, .home-content, .result-content")?.animate([{ opacity: .8 }, { opacity: 1 }], {
				duration,
				easing: "cubic-bezier(.2,.8,.2,1)"
			});
			return;
		}
		document.documentElement.style.setProperty("--scene-duration", `${duration}ms`);
		let hovered;
		const transition = document.startViewTransition(() => {
			update();
			if (pointer && matchMedia("(hover: hover)").matches) {
				hovered = [...root.querySelectorAll("button:not(:disabled), a[href]")].reverse().find((node) => {
					const r = node.getBoundingClientRect();
					return r.width && r.height && pointer.x >= r.left && pointer.x < r.right && pointer.y >= r.top && pointer.y < r.bottom;
				});
				hovered?.setAttribute("data-motion-hover", "");
			}
		});
		activeTransition = transition;
		transition.ready.catch(() => {});
		transition.updateCallbackDone.catch((error) => setTimeout(() => {
			throw error;
		}, 0));
		transition.finished.catch(() => {}).then(() => {
			if (hovered) requestAnimationFrame(() => requestAnimationFrame(() => hovered.removeAttribute("data-motion-hover")));
			if (activeTransition === transition) activeTransition = null;
		});
	}
	function commandFeedback(node, setting = false) {
		if (!node || reducedMotion(setting)) return;
		for (const animation of node.getAnimations()) animation.cancel();
		node.animate([
			{ transform: "scale(1)" },
			{
				transform: "scale(.9)",
				offset: .25
			},
			{ transform: "scale(1)" }
		], {
			duration: 180,
			easing: "cubic-bezier(.2,.8,.2,1)"
		});
	}
	// src/ui/components.js
	var Icon = memoView(function Icon({ name, size = 20 }) {
		if (name === "mana") return element(BattleGlyph, {
			name,
			size
		});
		return element("svg", {
			width: size,
			height: size,
			viewBox: "0 0 24 24",
			fill: "none",
			stroke: "currentColor",
			strokeWidth: "2",
			strokeLinecap: "square",
			strokeLinejoin: "miter",
			"aria-hidden": "true"
		}, element("path", { d: PIXEL_ICONS[name] || PIXEL_ICONS.shield }));
	});
	var battleGlyphs = {
		"battle-menu": [
			"M4 3h16v11l-2 4-6 4-6-4-2-4Z",
			"M8 8h2v7H8ZM14 8h2v7h-2Z",
			"#354753",
			"#f2d6a2"
		],
		mana: [
			"M12 1 20 7v10l-8 6-8-6V7Z",
			"M12 3v18M5 8l7 5 7-5",
			"#287fa5",
			"#9eeaff"
		],
		"quiz-mana": [
			"M3 3h16v3h2v15H3Z",
			"M6 7h5M6 11h3M15 10l4 4-4 5-4-5Z",
			"#344754",
			"#a9edff"
		],
		"quiz-repair": [
			"M3 3h16v3h2v15H3Z",
			"M6 7h5M6 11h3M12 10h8v5l-4 4-4-4ZM16 12v4M14 14h4",
			"#414b37",
			"#dfedb0"
		],
		fire: [
			"M12 1h2v6h4v4h3v7l-5 5H8l-5-5v-7h3V7h3v7h3Z",
			"M10 19h5v-4h-3v-3h-2Z",
			"#b44f29",
			"#ffd19a"
		],
		heal: [
			"M8 2h8v6h6v8h-6v6H8v-6H2V8h6Z",
			"M10 5h4v6h5v2h-5v6h-4v-6H5v-2h5Z",
			"#456b3f",
			"#dcf0ad"
		]
	};
	var BattleGlyph = memoView(function BattleGlyph({ name, size = 32 }) {
		const [shape, mark, fill, ink] = battleGlyphs[name];
		return element("svg", {
			className: "battle-glyph",
			viewBox: "0 0 24 24",
			width: size,
			height: size,
			fill,
			stroke: ink,
			strokeWidth: 1.5,
			strokeLinejoin: "miter",
			"aria-hidden": "true"
		}, element("path", { d: shape }), element("path", {
			d: mark,
			fill: "none",
			strokeWidth: 1.5
		}));
	});
	function BattleIcon({ name, cooldown = 0, duration = 1 }) {
		return element("span", {
			className: "battle-action-icon",
			"aria-hidden": "true"
		}, element(BattleGlyph, { name }), cooldown > 0 && element("svg", {
			className: "action-cooldown",
			viewBox: "0 0 32 32",
			width: 32,
			height: 32,
			fill: "none"
		}, element("rect", {
			x: 1.5,
			y: 1.5,
			width: 29,
			height: 29,
			pathLength: 100,
			stroke: "currentColor",
			strokeWidth: 2,
			strokeDasharray: 100,
			strokeDashoffset: Math.min(100, Math.max(0, cooldown / duration * 100))
		})));
	}
	function Stars({ count, size = 18 }) {
		return element("span", {
			className: "stars",
			"aria-label": `${count} dari 3 bintang`
		}, [
			1,
			2,
			3
		].map((n) => element("span", {
			className: n <= count ? "filled" : "",
			key: n
		}, element(Icon, {
			name: "star",
			size
		}))));
	}
	var Portrait = memoView(function Portrait({ id, large = false, animated = false, compact = false }) {
		return element("span", {
			className: "portrait" + (large ? " large" : ""),
			key: "portrait-" + id + "-" + large + "-" + animated + "-" + compact,
			onMount(host) {
				const canvas = host.querySelector("canvas");
				const ctx = canvas.getContext("2d");
				let active = true, raf = 0, clock = 0, previous = 0;
				let resume;
				const preference = matchMedia("(prefers-reduced-motion: reduce)");
				const observer = new MutationObserver(() => resume?.());
				observer.observe(document.documentElement, {
					attributes: true,
					attributeFilter: ["data-motion"]
				});
				const visibility = () => resume?.();
				document.addEventListener("visibilitychange", visibility);
				preference.addEventListener("change", visibility);
				const illustrationIndex = UNIT_IDS.indexOf(id);
				const illustration = illustrationIndex >= 0;
				loadSprite(illustration ? "assets/royal-ui/portraits.webp" : ACTORS[id].asset, illustration ? 7 : frameCount(id)).then((sprite) => {
					if (!active) return;
					const poses = sprite.frames.slice(0, 2);
					const draw = (now = 0) => {
						if (!active) return;
						raf = 0;
						if (document.hidden) {
							previous = 0;
							return;
						}
						if (previous) clock += Math.min(.05, (now - previous) / 1e3);
						previous = now;
						ctx.clearRect(0, 0, canvas.width, canvas.height);
						ctx.imageSmoothingEnabled = false;
						const frame = illustration ? sprite.frames[illustrationIndex] : sprite.frames[0];
						const padding = illustration ? 4 : 12;
						const maxWidth = illustration ? frame.width : Math.max(...poses.map((p) => p.width));
						const maxHeight = illustration ? frame.height : Math.max(...poses.map((p) => p.height));
						const scale = Math.min((canvas.width - padding * 2) / maxWidth, (canvas.height - padding * 2) / maxHeight);
						const moving = animated && !illustration && !reducedMotion(document.documentElement.dataset.motion === "reduced");
						const breath = moving ? Math.sin(clock * Math.PI * 2 / 2.2) : 0;
						ctx.save();
						ctx.translate(canvas.width / 2, canvas.height - padding);
						ctx.scale(1 - breath * .003, 1 + breath * .006);
						ctx.drawImage(sprite.image, frame.x, frame.y, frame.width, frame.height, -frame.width * scale / 2, -frame.height * scale, frame.width * scale, frame.height * scale);
						ctx.restore();
						if (moving) raf = requestAnimationFrame(draw);
					};
					resume = () => {
						if (!raf && active) draw(performance.now());
					};
					draw();
				}).catch(() => {
					if (active) host.replaceChildren(element("span", { className: "portrait-fallback" }, Icon({ name: "shield" }), ACTORS[id].name));
				});
				return () => {
					active = false;
					cancelAnimationFrame(raf);
					observer.disconnect();
					document.removeEventListener("visibilitychange", visibility);
					preference.removeEventListener("change", visibility);
				};
			}
		}, element("canvas", {
			width: large ? 640 : 192,
			height: large ? 720 : compact ? 280 : 192,
			role: "img",
			"aria-label": ACTORS[id].name
		}));
	});
	function Modal({ title, children, onClose, className = "" }) {
		const titleId = "dialog-" + Array.from(title).map((c) => c.codePointAt(0).toString(16)).join("-");
		return element("div", {
			className: "modal-shade",
			key: titleId
		}, element("div", {
			className: "modal " + className,
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": titleId,
			tabIndex: -1,
			onKeyDown(event) {
				if (event.key === "Escape" && onClose) {
					event.preventDefault();
					event.stopPropagation();
					onClose();
				}
				if (event.key !== "Tab") return;
				const dialog = event.currentTarget;
				const items = [...dialog.querySelectorAll("button:not(:disabled),input:not(:disabled),select,a[href],[tabindex=\"0\"]")].filter((e) => e.getClientRects().length);
				const first = items[0], last = items.at(-1);
				if (!first) {
					event.preventDefault();
					dialog.focus();
					return;
				}
				if (!items.includes(document.activeElement)) {
					event.preventDefault();
					(event.shiftKey ? last : first).focus();
				} else if (event.shiftKey && document.activeElement === first) {
					event.preventDefault();
					last.focus();
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault();
					first.focus();
				}
			}
		}, element("div", { className: "modal-heading" }, element("h2", { id: titleId }, title), onClose && element("button", {
			className: "icon-button",
			"aria-label": "Tutup dialog",
			onClick: onClose
		}, Icon({ name: "close" }))), children));
	}
	var Gauge = memoView(function Gauge({ value, max, label, kind = "hp", description }) {
		const ratio = Math.max(0, Math.min(1, value / max));
		return element("div", {
			className: `gauge-wrap ${kind}`,
			title: description
		}, element("div", { className: "gauge-label" }, element("span", null, label), element("strong", null, Math.ceil(value), " ", element("small", null, "/ ", max))), element("div", {
			className: "gauge",
			role: "progressbar",
			"aria-label": label,
			"aria-valuenow": Math.ceil(value),
			"aria-valuemin": 0,
			"aria-valuemax": max,
			"aria-valuetext": description ? `${Math.ceil(value)} dari ${max}. ${description}` : void 0
		}, element("span", {
			className: "gauge-trail",
			style: { transform: `scaleX(${ratio})` }
		}), element("span", { style: { transform: `scaleX(${ratio})` } })));
	});
	// src/game/music-scene.js
	function battleMusicScene(engine) {
		if (engine.result) return engine.result.won ? "victory" : "defeat";
		return engine.active.some((actor) => actor.team === 1 && ACTORS[actor.kind]?.boss) ? "boss" : "battle";
	}
	// src/ui/battle-hud.js
	function summonState(unit, snapshot, slot, blocked) {
		const cooldown = snapshot.cooldowns[slot];
		const state = cooldown > 0 ? "cooldown" : snapshot.units >= 12 ? "full" : snapshot.mana < unit.cost ? "mana" : blocked ? "blocked" : "ready";
		return {
			state,
			disabled: blocked || state !== "ready",
			reason: cooldown > 0 ? `${Math.ceil(cooldown)} dtk` : snapshot.units >= 12 ? "Penuh" : snapshot.mana < unit.cost ? `−${Math.ceil(unit.cost - snapshot.mana)}` : "Panggil"
		};
	}
	function battleLabels(s) {
		return {
			fire: s.fire > 0 ? `${Math.ceil(s.fire)} dtk` : "F · Siap",
			heal: s.heal > 0 ? `${Math.ceil(s.heal)} dtk` : "R · Siap",
			mana: s.quizCooldown > 0 ? `${Math.ceil(s.quizCooldown)} dtk` : s.mana >= 200 ? "Mana penuh" : "Q · Siap",
			repair: s.quizCooldown > 0 ? `${Math.ceil(s.quizCooldown)} dtk · ${3 - s.repairs}/3` : s.repairs >= 3 ? "Habis · 0/3" : s.hp >= s.maxHP ? `HP penuh · ${3 - s.repairs}/3` : `E · ${3 - s.repairs}/3`
		};
	}
	function model(controller) {
		const state = controller.state, s = state.snapshot, e = controller.engine;
		if (!state.ready || s.paused || s.quiz || s.quizReward || state.tutorial >= 0 || state.portrait || state.confirmExit || state.confirmRestart || state.manaInfo || state.diagnostics) return null;
		const actors = e.active;
		const cards = e.deck.map((id, slot) => summonState(UNITS[id], s, slot, false));
		return {
			s,
			e,
			actors,
			cards,
			signature: JSON.stringify([
				state.attempt,
				state.failures.length,
				s.wave,
				s.waveCount,
				s.speed,
				s.message,
				s.bossName,
				s.maxHP,
				s.enemyMaxHP,
				s.bossMaxHP,
				s.repairs,
				s.hp >= s.maxHP,
				s.mana >= 200,
				s.fire > 0,
				s.heal > 0,
				s.quizCooldown > 0,
				e.castleDefenseActive(0),
				e.castleDefenseActive(1),
				cards.map((c) => c.state),
				actors.map((a) => a.id)
			])
		};
	}
	function gauge(root) {
		return {
			root,
			bar: root.querySelector(".gauge"),
			number: root.querySelector(".gauge-label strong").firstChild,
			fills: [...root.querySelectorAll(".gauge > span")],
			description: root.getAttribute("title"),
			value: null
		};
	}
	function updateGauge(binding, value, max) {
		if (binding.value === value) return;
		binding.value = value;
		const rounded = Math.ceil(value);
		updateText(binding.number, rounded);
		updateProps(binding.bar, {
			"aria-valuenow": rounded,
			"aria-valuetext": binding.description ? `${rounded} dari ${max}. ${binding.description}` : void 0
		});
		for (const fill of binding.fills) updateProps(fill, { style: { transform: `scaleX(${Math.max(0, Math.min(1, value / max))})` } });
	}
	var BattleHUD = class {
		constructor(controller) {
			const current = model(controller);
			if (!current) return;
			this.signature = current.signature;
			const root = controller.root;
			this.player = gauge(root.querySelector(".battle-hud > .gauge-wrap"));
			this.enemy = gauge(root.querySelector(".battle-hud > .gauge-wrap.enemy"));
			this.mana = gauge(root.querySelector(".mana-panel > .gauge-wrap"));
			const boss = root.querySelector(".boss-bar > .gauge-wrap");
			this.boss = boss ? gauge(boss) : null;
			this.dots = [...root.querySelectorAll(".battle-minimap i")].map((node) => ({
				node,
				x: null,
				hp: null
			}));
			this.cards = [...root.querySelectorAll(".summon-card")].map((node) => ({
				status: node.querySelector("small"),
				recharge: node.querySelector(".summon-recharge > span")
			}));
			this.commands = [
				[
					"fire",
					"battle-fire-state",
					30
				],
				[
					"heal",
					"battle-heal-state",
					25
				],
				[
					"mana",
					"battle-quiz-mana-state",
					30
				],
				[
					"repair",
					"battle-quiz-repair-state",
					30
				]
			].map(([key, id, duration]) => ({
				key,
				duration,
				text: root.querySelector(`#${id}`).firstChild,
				ring: root.querySelector(`#${id}`).closest("button").querySelector(".action-cooldown rect")
			}));
		}
		update(controller) {
			if (!this.signature) return false;
			const current = model(controller);
			if (!current || current.signature !== this.signature) return false;
			const { s, e, actors, cards } = current;
			updateGauge(this.player, s.hp, s.maxHP);
			updateGauge(this.enemy, s.enemyHP, s.enemyMaxHP);
			updateGauge(this.mana, Math.floor(s.mana), 200);
			if (this.boss) updateGauge(this.boss, s.bossHP, s.bossMaxHP);
			actors.forEach((actor, index) => {
				const dot = this.dots[index];
				if (dot.x !== actor.x) {
					dot.x = actor.x;
					updateProps(dot.node, { style: { left: `${8 + actor.x / e.level.trackLength * 84}%` } });
				}
				if (dot.hp !== actor.hp) {
					dot.hp = actor.hp;
					updateProps(dot.node, { title: `${ACTORS[actor.kind].name} · ${actor.team ? "Musuh" : "Kerajaan"} · HP ${Math.ceil(actor.hp)}/${actor.maxHP}` });
				}
			});
			cards.forEach((card, slot) => {
				const binding = this.cards[slot], unit = UNITS[e.deck[slot]];
				updateText(binding.status.lastChild, card.reason);
				if (card.state === "mana") updateProps(binding.status, { "aria-label": `Kurang ${Math.ceil(unit.cost - s.mana)} mana` });
				if (binding.recharge) updateProps(binding.recharge, { style: { transform: `scaleX(${Math.max(0, 1 - s.cooldowns[slot] / unit.cooldown)})` } });
			});
			const labels = battleLabels(s);
			for (const command of this.commands) {
				updateText(command.text, labels[command.key]);
				if (command.ring) {
					const cooldown = command.key === "fire" ? s.fire : command.key === "heal" ? s.heal : s.quizCooldown;
					updateProps(command.ring, { strokeDashoffset: Math.min(100, Math.max(0, cooldown / command.duration * 100)) });
				}
			}
			return true;
		}
	};
	// src/ui/Battle.js
	function Battle(props) {
		return element("div", {
			className: "battle-host",
			key: props.key,
			onMount(host) {
				host.controller = new BattleController(host, props);
				return () => host.controller.dispose();
			},
			onUpdate(host) {
				host.controller.update(props);
			}
		});
	}
	var BattleController = class {
		constructor(root, props) {
			this.root = root;
			this.props = props;
			this.engine = new GameEngine(props.level, props.save);
			this.canvas = { current: null };
			this.drag = { current: null };
			this.keys = { current: /* @__PURE__ */ new Set() };
			this.orientation = matchMedia("(orientation: portrait) and (max-width: 900px)");
			this.state = {
				snapshot: this.engine.snapshot(),
				loading: 0,
				ready: false,
				failures: [],
				attempt: 0,
				tutorial: props.level === 1 && !props.save.settings.tutorialDone ? 0 : -1,
				confirmExit: false,
				confirmRestart: false,
				portrait: this.orientation.matches,
				diagnostics: false,
				manaInfo: false,
				fullscreen: !!document.fullscreenElement,
				fullscreenPending: false,
				fullscreenError: "",
				fps: 0
			};
			this.active = true;
			this.motionSignature = this.motionKey();
			this.dispatch = (command) => {
				const accepted = this.engine.command(command);
				if (accepted && ["skill", "quiz"].includes(command.type)) commandFeedback(this.root.querySelector(`[data-action="${command.type === "skill" ? command.skill : `quiz-${command.kind}`}"] .battle-action-icon`), this.props.settings.reducedMotion);
				if (accepted) this.setState("manaInfo", false);
				if (accepted && command.type === "summon") commandFeedback(this.root.querySelectorAll(".summon-card .portrait")[command.slot], this.props.settings.reducedMotion);
				this.setState("snapshot", this.engine.snapshot());
			};
			this.rotate = () => {
				this.setState("portrait", this.orientation.matches);
				if (this.orientation.matches) this.dispatch({
					type: "pause",
					value: true
				});
			};
			this.orientation.addEventListener("change", this.rotate);
			if (this.state.portrait) this.engine.command({
				type: "pause",
				value: true
			});
			this.listen();
			this.render();
			this.load();
		}
		setState(name, update) {
			if (!this.active) return;
			const value = typeof update === "function" ? update(this.state[name]) : update;
			if (Object.is(value, this.state[name])) return;
			this.state[name] = value;
			if (this.pending) return;
			this.pending = true;
			queueMicrotask(() => {
				this.pending = false;
				if (this.active) {
					const signature = this.motionKey();
					const changed = signature !== this.motionSignature;
					this.motionSignature = signature;
					if (changed) transitionUI(() => {
						if (this.active) this.render();
					}, this.root, this.props.settings.reducedMotion, 130);
					else this.render();
				}
			});
		}
		motionKey() {
			const s = this.state;
			return JSON.stringify([
				s.ready,
				s.tutorial,
				s.portrait,
				s.confirmExit,
				s.confirmRestart,
				s.snapshot.paused,
				s.snapshot.quiz?.phase,
				s.snapshot.quiz?.question.id
			]);
		}
		update(props) {
			this.props = props;
			this.hud = null;
			this.render();
		}
		load() {
			this.stopRendering?.();
			const renderer = new Renderer(this.canvas.current);
			this.renderer = renderer;
			const resize = new ResizeObserver(([entry]) => renderer.resize(entry.contentRect.width, entry.contentRect.height));
			resize.observe(this.canvas.current);
			let active = true, raf = 0, last = 0, hud = 0, frames = 0, sample = 0;
			this.stopRendering = () => {
				active = false;
				cancelAnimationFrame(raf);
				resize.disconnect();
				this.keys.current.clear();
			};
			this.setState("ready", false);
			this.setState("loading", 0);
			renderer.load(this.engine, (fraction) => {
				if (active) this.setState("loading", fraction);
			}).then(() => {
				if (!active) return;
				this.setState("failures", renderer.failures);
				renderer.render(this.engine, reducedMotion(this.props.settings.reducedMotion));
				this.setState("ready", true);
				const loop = (now) => {
					if (!active || !this.active) return;
					const engine = this.engine;
					const dt = last ? (now - last) / 1e3 : 0;
					last = now;
					if (this.state.tutorial < 0) engine.advance(dt);
					this.props.audio.setScene(battleMusicScene(engine));
					engine.cameraInput = !engine.busy ? this.keys.current.has("ArrowRight") ? 1 : this.keys.current.has("ArrowLeft") ? -1 : 0 : 0;
					renderer.render(engine, reducedMotion(this.props.settings.reducedMotion), Math.min(dt, .1));
					for (const event of engine.drainEvents()) if (event.type === "sound") this.props.audio.play(event.sound);
					else if (!this.reported) {
						this.setState("snapshot", engine.snapshot());
						this.reported = true;
						this.props.onResult(event.result);
					}
					if (now - hud >= 100) {
						hud = now;
						this.setState("snapshot", engine.snapshot());
					}
					frames++;
					if (now - sample >= 1e3) {
						const fps = Math.round(frames * 1e3 / (now - sample));
						if (this.state.diagnostics) this.setState("fps", fps);
						else this.state.fps = fps;
						frames = 0;
						sample = now;
					}
					if (active && this.active) raf = requestAnimationFrame(loop);
				};
				raf = requestAnimationFrame(loop);
			});
		}
		listen() {
			const { engine, keys, drag, dispatch } = this;
			const onKey = (e) => {
				const { ready, tutorial, portrait, confirmExit, confirmRestart } = this.state;
				if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
				if (e.code === "Backquote") {
					this.setState("diagnostics", (v) => !v);
					return;
				}
				if (!ready || tutorial >= 0 || portrait || confirmExit || confirmRestart || e.repeat) return;
				const key = e.key.toLowerCase();
				if (key === "escape" && document.fullscreenElement) {
					dispatch({
						type: "pause",
						value: true
					});
					return;
				}
				if (key === "escape" && this.state.manaInfo) {
					e.preventDefault();
					this.setState("manaInfo", false);
					this.root.querySelector(".mana-info-toggle")?.focus();
					return;
				}
				if (key === "escape" || e.code === "Space") {
					if (e.code === "Space" && e.target?.closest("button")) return;
					e.preventDefault();
					dispatch({
						type: "pause",
						value: !engine.paused
					});
					return;
				}
				if (engine.paused) return;
				if (engine.quiz) {
					const choice = "abcd".indexOf(key);
					if (choice >= 0 || /^[1-4]$/.test(key)) {
						e.preventDefault();
						dispatch({
							type: "answer",
							choice: choice >= 0 ? choice : Number(key) - 1
						});
					}
					return;
				}
				if (/^[1-5]$/.test(key)) dispatch({
					type: "summon",
					slot: Number(key) - 1
				});
				else if (key === "q" || key === "e") dispatch({
					type: "quiz",
					kind: key === "q" ? "mana" : "repair"
				});
				else if (key === "f" || key === "r") dispatch({
					type: "skill",
					skill: key === "f" ? "fire" : "heal"
				});
				else if (e.key.startsWith("Arrow")) {
					e.preventDefault();
					keys.current.add(e.key);
				}
			};
			const up = (e) => keys.current.delete(e.key);
			const pause = () => {
				keys.current.clear();
				drag.current = null;
				engine.cameraDragging = false;
				engine.cameraInput = 0;
				engine.cameraImpulse = 0;
				dispatch({
					type: "pause",
					value: true
				});
			};
			const visibility = () => {
				if (document.hidden) pause();
			};
			const dismissMana = (event) => {
				if (this.state.manaInfo && !event.target.closest(".mana-panel")) this.setState("manaInfo", false);
			};
			const fullscreen = () => {
				const active = !!document.fullscreenElement;
				if (this.state.fullscreen && !active) pause();
				this.setState("fullscreen", active);
			};
			window.addEventListener("keydown", onKey);
			window.addEventListener("keyup", up);
			window.addEventListener("blur", pause);
			document.addEventListener("visibilitychange", visibility);
			document.addEventListener("pointerdown", dismissMana);
			document.addEventListener("fullscreenchange", fullscreen);
			this.stopListening = () => {
				window.removeEventListener("keydown", onKey);
				window.removeEventListener("keyup", up);
				window.removeEventListener("blur", pause);
				document.removeEventListener("visibilitychange", visibility);
				document.removeEventListener("pointerdown", dismissMana);
				document.removeEventListener("fullscreenchange", fullscreen);
			};
		}
		async toggleFullscreen() {
			if (this.state.fullscreenPending) return;
			this.setState("fullscreenPending", true);
			this.setState("fullscreenError", "");
			try {
				if (document.fullscreenElement) await document.exitFullscreen();
				else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
			} catch {
				this.setState("fullscreenError", "Mode layar penuh belum dapat diubah. Coba lagi.");
			} finally {
				this.setState("fullscreen", !!document.fullscreenElement);
				this.setState("fullscreenPending", false);
			}
		}
		dispose() {
			this.active = false;
			this.stopRendering?.();
			this.stopListening();
			this.orientation.removeEventListener("change", this.rotate);
		}
		render() {
			if (this.hud?.update(this)) return;
			const { level, onExit, onRestart, onTutorial, settings, onSettings } = this.props;
			const { snapshot, loading, ready, failures, attempt, tutorial, confirmExit, confirmRestart, portrait, diagnostics, fps } = this.state;
			const { engine, canvas, drag, dispatch } = this;
			const setAttempt = (value) => this.setState("attempt", value);
			const setTutorial = (value) => this.setState("tutorial", value);
			const setConfirmExit = (value) => this.setState("confirmExit", value);
			const setConfirmRestart = (value) => this.setState("confirmRestart", value);
			const finishTutorial = () => {
				setTutorial(-1);
				onTutorial();
			};
			const tutorials = [
				["Pertahankan gerbang kerajaan", "Bentengmu berada di kiri. Lindungi bentengmu dan dorong pasukan untuk menghancurkan benteng lawan di kanan."],
				["Panggil pasukan dengan mana", "Tekan kartu Prajurit atau angka 1. Panggil Pemanah di belakangnya. Mana pulih otomatis, jadi tidak perlu terburu-buru."],
				["Pilih saat yang tepat", "Hujan Api menyerang musuh; Pemulihan menyembuhkan pasukan. Kuis adalah bantuan opsional. Saat menjawab, battle berjalan lambat 0,1×."]
			];
			const disabled = !ready || snapshot.paused || !!snapshot.quiz || tutorial >= 0;
			this.props.audio.setScene(battleMusicScene(engine));
			this.props.audio.setDucked(disabled);
			const quiz = snapshot.quiz;
			const labels = battleLabels(snapshot);
			const view = buildView(() => element("main", { className: "battle-screen" }, element("header", { className: "battle-title" }, element("span", null, element(Icon, { name: "flag" }), element("strong", null, engine.level.name), element("span", { className: "subtle" }, "Sektor ", level)), element("button", {
				className: "text-button battle-menu-button",
				"data-action": "battle-menu",
				"aria-label": "Menu pertempuran",
				"aria-haspopup": "dialog",
				"aria-expanded": snapshot.paused,
				"aria-keyshortcuts": "Escape",
				title: "Buka menu dan jeda pertempuran (Esc)",
				disabled: !ready || tutorial >= 0,
				onClick: (event) => {
					commandFeedback(event.currentTarget.querySelector(".battle-action-icon"), settings.reducedMotion);
					dispatch({
						type: "pause",
						value: true
					});
				}
			}, element(BattleIcon, { name: "battle-menu" }), element("span", { className: "battle-menu-label" }, "Menu pertempuran"))), element("section", {
				className: "battle-frame",
				"data-reward": snapshot.quizReward?.kind,
				"data-paused": snapshot.paused,
				"aria-label": "Medan pertempuran"
			}, element("div", { className: "battle-hud" }, element(Gauge, {
				value: snapshot.hp,
				max: snapshot.maxHP,
				label: "Benteng kerajaan",
				description: engine.castleDefenseActive(0) ? "Busur-X aktif: menembak lawan terdekat dalam jangkauan." : "Busur-X aktif saat HP benteng di bawah 50%."
			}), element("div", { className: "wave-label" }, element("span", null, "Gelombang"), element("strong", null, snapshot.wave, " ", element("small", null, "/ ", snapshot.waveCount))), element(Gauge, {
				value: snapshot.enemyHP,
				max: snapshot.enemyMaxHP,
				label: "Benteng lawan",
				kind: "enemy",
				description: engine.castleDefenseActive(1) ? "Busur-X aktif: menembak pasukan kerajaan dalam jangkauan." : "Busur-X aktif saat HP benteng di bawah 50%."
			}), element("button", {
				className: "icon-button battle-speed-button",
				disabled,
				onClick: () => dispatch({ type: "speed" }),
				"aria-label": `Kecepatan ${snapshot.speed} kali`
			}, snapshot.speed, "×")), element("div", { className: "arena" }, element("div", {
				className: "battle-minimap",
				role: "img",
				"aria-label": `Posisi pasukan: ${snapshot.units} sekutu, ${engine.active.filter((a) => a.team === 1).length} musuh`
			}, element("span", { className: "map-fort" }, element(Icon, {
				name: "crown",
				size: 23
			})), element("span", { className: "map-fort enemy-fort" }, element(Icon, {
				name: "crown",
				size: 23
			})), engine.active.map((actor) => element("i", {
				key: actor.id,
				className: actor.team ? "enemy-dot" : "",
				title: `${ACTORS[actor.kind].name} · ${actor.team ? "Musuh" : "Kerajaan"} · HP ${Math.ceil(actor.hp)}/${actor.maxHP}`,
				style: { left: `${8 + actor.x / engine.level.trackLength * 84}%` }
			}))), element("canvas", {
				ref: canvas,
				role: "img",
				"aria-label": "Arena: pasukan kerajaan bergerak dari kiri menuju benteng lawan di kanan.",
				onPointerDown: (e) => {
					if (disabled) return;
					drag.current = {
						id: e.pointerId,
						x: e.clientX,
						time: e.timeStamp,
						velocity: 0
					};
					engine.cameraDragging = true;
					engine.cameraImpulse = void 0;
					engine.manualCameraUntil = engine.seconds + 3;
					e.currentTarget.setPointerCapture(e.pointerId);
				},
				onPointerMove: (e) => {
					if (drag.current === null || e.pointerId !== drag.current.id || disabled) return;
					const before = engine.camera;
					engine.camera = Math.max(0, Math.min(engine.level.trackLength - 480, engine.camera - (e.clientX - drag.current.x) * 480 / (e.currentTarget.clientWidth * (this.renderer?.cameraPanScale ?? 1))));
					engine.manualCameraUntil = engine.seconds + 3;
					const elapsed = Math.max(1 / 120, (e.timeStamp - drag.current.time) / 1e3);
					drag.current.velocity = drag.current.velocity * .4 + (engine.camera - before) / elapsed * .6;
					drag.current.x = e.clientX;
					drag.current.time = e.timeStamp;
				},
				onPointerUp: (e) => {
					if (drag.current && e.pointerId !== drag.current.id) return;
					engine.cameraDragging = false;
					engine.cameraImpulse = drag.current && e.timeStamp - drag.current.time < 80 ? drag.current.velocity : 0;
					drag.current = null;
				},
				onPointerCancel: () => {
					engine.cameraDragging = false;
					engine.cameraImpulse = 0;
					drag.current = null;
				}
			}), snapshot.quizReward && !quiz && element("div", {
				key: `quiz-reward-${snapshot.quizReward.id}`,
				className: `quiz-reward-notice reward-${snapshot.quizReward.kind}`,
				role: "status",
				style: { opacity: Math.min(1, snapshot.quizReward.life / .3) }
			}, element("span", { className: "quiz-reward-icon" }, element(BattleGlyph, {
				name: snapshot.quizReward.kind === "mana" ? "mana" : "quiz-repair",
				size: 32
			})), element("strong", null, rewardText(snapshot.quizReward))), !ready && element("div", { className: "arena-loading" }, element(Icon, {
				name: "crown",
				size: 42
			}), element("h2", null, "Menyiapkan medan perang"), element("progress", {
				value: loading,
				max: 1
			}), element("p", null, Math.round(loading * 100), "% aset dimuat")), snapshot.message && ready && element("div", {
				className: "battle-notice",
				role: "status"
			}, snapshot.message), snapshot.bossName && element("div", { className: "boss-bar" }, element(Gauge, {
				value: snapshot.bossHP,
				max: snapshot.bossMaxHP,
				label: snapshot.bossName,
				kind: "enemy"
			})), diagnostics && element("output", { className: "diagnostics" }, fps, " FPS · ", engine.actors.length, " entitas ·", " ", engine.projectiles.length, " proyektil · save v1 ·", " ", failures.length, " aset gagal")), element("div", { className: "battle-controls" }, element("div", { className: "mana-panel" }, element("button", {
				className: "mana-info-toggle",
				"aria-label": "Informasi mana",
				"aria-expanded": this.state.manaInfo && !disabled,
				"aria-controls": "battle-mana-info",
				"data-full": snapshot.mana >= 200,
				disabled,
				onClick: (event) => {
					this.setState("manaInfo", !this.state.manaInfo);
					commandFeedback(event.currentTarget.querySelector(".battle-action-icon"), settings.reducedMotion);
				}
			}, element(BattleIcon, { name: "mana" })), element(Gauge, {
				value: Math.floor(snapshot.mana),
				max: 200,
				label: "Mana",
				kind: "mana"
			}), element("span", { className: "subtle" }, "+8 / detik ", element("span", null, snapshot.units, "/12 pasukan")), element("div", {
				id: "battle-mana-info",
				className: "mana-info",
				role: "region",
				"aria-label": "Tentang mana",
				hidden: !this.state.manaInfo || disabled
			}, element("strong", null, "Mana untuk memanggil pasukan"), element("p", null, "Pulih 8 mana/detik, maksimum 200. Lihat biaya di kartu pasukan. Jawaban Kuis Mana yang benar menambah mana."), element("button", {
				"aria-label": "Tutup informasi mana",
				onClick: () => {
					this.setState("manaInfo", false);
					this.root.querySelector(".mana-info-toggle")?.focus();
				}
			}, "Mengerti", element(Icon, {
				name: "check",
				size: 16
			})))), element("div", { className: "battle-deck" }, engine.deck.map((id, slot) => {
				const unit = UNITS[id], cd = snapshot.cooldowns[slot];
				const { state: cardState, reason, disabled: cardDisabled } = summonState(unit, snapshot, slot, disabled);
				return element("button", {
					key: id,
					className: `summon-card ${cardState === "ready" ? "available" : ""}`,
					"data-state": cardState,
					"data-hero": id,
					disabled: cardDisabled,
					"aria-label": `Panggil ${unit.name}, ${unit.cost} mana`,
					"aria-describedby": `summon-state-${slot}`,
					onClick: () => dispatch({
						type: "summon",
						slot
					})
				}, element("span", { className: "card-top" }, element("kbd", null, slot + 1), element("span", null, element(Icon, {
					name: "mana",
					size: 16
				}), unit.cost)), element(Portrait, {
					id,
					compact: true
				}), element("strong", null, unit.name), element("small", {
					id: `summon-state-${slot}`,
					"aria-label": cardState === "mana" ? `Kurang ${Math.ceil(unit.cost - snapshot.mana)} mana` : void 0
				}, cardState === "mana" && element(Icon, {
					name: "mana",
					size: 12
				}), reason), cd > 0 && element("span", {
					className: "summon-recharge",
					"aria-hidden": "true"
				}, element("span", { style: { transform: `scaleX(${Math.max(0, 1 - cd / unit.cooldown)})` } })));
			})), element("div", { className: "battle-skills" }, element("button", {
				className: "battle-command command-fire",
				"data-action": "fire",
				"data-state": snapshot.fire > 0 ? "cooldown" : disabled ? "blocked" : "ready",
				"aria-label": "Hujan Api",
				"aria-describedby": "battle-fire-state",
				"aria-keyshortcuts": "F",
				title: "Serang semua musuh dengan 320 damage sihir. Pulih dalam 30 detik.",
				disabled: disabled || snapshot.fire > 0,
				onClick: () => dispatch({
					type: "skill",
					skill: "fire"
				})
			}, element(BattleIcon, {
				name: "fire",
				cooldown: snapshot.fire,
				duration: 30
			}), element("span", null, "Hujan Api", element("small", { id: "battle-fire-state" }, labels.fire))), element("button", {
				className: "battle-command command-heal",
				"data-action": "heal",
				"data-state": snapshot.heal > 0 ? "cooldown" : disabled ? "blocked" : "ready",
				"aria-label": "Pemulihan",
				"aria-describedby": "battle-heal-state",
				"aria-keyshortcuts": "R",
				title: "Pulihkan HP pasukan yang terluka. Pulih dalam 25 detik.",
				disabled: disabled || snapshot.heal > 0,
				onClick: () => dispatch({
					type: "skill",
					skill: "heal"
				})
			}, element(BattleIcon, {
				name: "heal",
				cooldown: snapshot.heal,
				duration: 25
			}), element("span", null, "Pemulihan", element("small", { id: "battle-heal-state" }, labels.heal))))), element("footer", { className: "battle-bottom" }, element("span", { className: "subtle" }, "Geser arena untuk melihat jalur"), element("button", {
				className: "battle-command command-quiz-mana",
				"data-action": "quiz-mana",
				"data-state": snapshot.quizCooldown > 0 ? "cooldown" : snapshot.mana >= 200 ? "full" : disabled ? "blocked" : "ready",
				"aria-label": "Kuis Mana",
				"aria-describedby": "battle-quiz-mana-state",
				"aria-keyshortcuts": "Q",
				title: "Jawab kuis untuk memperoleh tambahan mana. Kuis berbagi waktu tunggu 30 detik.",
				disabled: disabled || snapshot.quizCooldown > 0 || snapshot.mana >= 200,
				onClick: () => dispatch({
					type: "quiz",
					kind: "mana"
				})
			}, element(BattleIcon, {
				name: "quiz-mana",
				cooldown: snapshot.quizCooldown,
				duration: 30
			}), element("span", { className: "command-copy" }, "Kuis Mana", element("small", { id: "battle-quiz-mana-state" }, labels.mana))), element("button", {
				className: "battle-command command-quiz-repair",
				"data-action": "quiz-repair",
				"data-state": snapshot.quizCooldown > 0 ? "cooldown" : snapshot.repairs >= 3 ? "limit" : snapshot.hp >= snapshot.maxHP ? "full" : disabled ? "blocked" : "ready",
				"aria-label": "Kuis Perbaikan",
				"aria-describedby": "battle-quiz-repair-state",
				"aria-keyshortcuts": "E",
				title: "Jawaban benar memperbaiki 25% HP benteng, maksimal 3 kali per battle.",
				disabled: disabled || snapshot.quizCooldown > 0 || snapshot.repairs >= 3 || snapshot.hp >= snapshot.maxHP,
				onClick: () => dispatch({
					type: "quiz",
					kind: "repair"
				})
			}, element(BattleIcon, {
				name: "quiz-repair",
				cooldown: snapshot.quizCooldown,
				duration: 30
			}), element("span", { className: "command-copy" }, "Kuis Perbaikan", element("small", { id: "battle-quiz-repair-state" }, labels.repair))))), !!failures.length && element("div", {
				className: "asset-warning",
				role: "status"
			}, failures.length, " aset gagal dimuat. Visual pengganti aktif.", " ", element("button", { onClick: () => {
				dispatch({
					type: "pause",
					value: true
				});
				setAttempt((v) => v + 1);
			} }, "Muat ulang aset")), tutorial >= 0 && ready && !portrait && element(Modal, { title: tutorials[tutorial][0] }, element("div", { className: "tutorial-emblem" }, element(Icon, {
				name: tutorial === 0 ? "shield" : tutorial === 1 ? "sword" : "book",
				size: 44
			})), element("p", null, tutorials[tutorial][1]), element("div", { className: "modal-actions" }, element("button", {
				className: "text-button",
				onClick: finishTutorial
			}, "Lewati tutorial"), element("button", {
				className: "primary",
				onClick: () => tutorial < 2 ? setTutorial(tutorial + 1) : finishTutorial()
			}, tutorial < 2 ? "Berikutnya" : "Mulai bertempur", element(Icon, { name: "arrow" }))), element("p", { className: "subtle" }, tutorial + 1, " dari 3 · Battle belum dimulai.")), quiz && !snapshot.paused && element(Modal, {
				title: quiz.kind === "mana" ? "Gulungan Mana" : "Gulungan Perbaikan",
				className: "quiz-modal"
			}, element("div", { className: "quiz-meta" }, element("span", null, quiz.question.topic), element("span", null, quiz.phase === "answering" ? `${Math.ceil(quiz.remaining)} detik` : "Jawaban terkunci")), element("progress", {
				value: quiz.remaining,
				max: 15
			}), element("p", { className: "quiz-question" }, quiz.question.prompt), element("div", { className: "quiz-options" }, quiz.question.options.map((option, i) => element("button", {
				key: i,
				className: quiz.phase === "feedback" ? i === quiz.question.answer ? "correct" : i === quiz.selected ? "incorrect" : "" : "",
				disabled: quiz.phase !== "answering",
				onClick: () => dispatch({
					type: "answer",
					choice: i
				})
			}, element("kbd", null, "ABCD"[i]), option, quiz.phase === "feedback" && i === quiz.question.answer && element(Icon, { name: "check" })))), quiz.phase === "feedback" ? element("div", {
				className: "quiz-feedback",
				role: "status"
			}, element("strong", {
				className: quiz.reward ? "quiz-reward-result" : void 0,
				"aria-label": quiz.reward ? `Jawaban benar. ${rewardText(quiz.reward)}` : void 0
			}, quiz.reward && element(BattleGlyph, {
				name: quiz.reward.kind === "mana" ? "mana" : "quiz-repair",
				size: 28
			}), quiz.reward ? rewardText(quiz.reward) : quiz.correct ? "Jawaban benar. Bantuan diterima!" : quiz.selected === -1 ? "Waktu habis. Mari pelajari jawabannya." : "Belum tepat. Ini penjelasannya."), element("p", null, quiz.question.explanation), element("button", {
				className: "primary",
				onClick: () => dispatch({ type: "closeQuiz" })
			}, "Kembali ke pertempuran", element(Icon, { name: "arrow" }))) : element("p", { className: "subtle" }, "Battle berjalan 0,1×. Tekan Space untuk jeda.")), snapshot.paused && !portrait && tutorial < 0 && !confirmExit && !confirmRestart && element(Modal, { title: "Pertempuran dijeda" }, element("p", null, "Pasukan menunggu perintahmu. Waktu dan cooldown berhenti."), element("div", { className: "pause-actions" }, element("button", {
				className: "primary",
				onClick: () => dispatch({
					type: "pause",
					value: false
				})
			}, element(Icon, { name: "play" }), "Lanjutkan pertempuran"), element("button", {
				className: "secondary",
				"data-action": "fullscreen",
				"aria-pressed": this.state.fullscreen,
				disabled: !document.fullscreenEnabled || this.state.fullscreenPending,
				title: document.fullscreenEnabled ? void 0 : "Browser ini belum mendukung layar penuh.",
				onClick: () => this.toggleFullscreen()
			}, element(Icon, { name: this.state.fullscreen ? "collapse" : "expand" }), this.state.fullscreen ? "Keluar layar penuh" : "Layar penuh"), element("button", {
				className: "secondary",
				onClick: () => onSettings({
					...settings,
					music: !settings.music
				})
			}, element(Icon, { name: settings.music ? "sound" : "mute" }), "Musik: ", settings.music ? "aktif" : "mati"), element("button", {
				className: "secondary",
				onClick: () => onSettings({
					...settings,
					sfx: !settings.sfx
				})
			}, "Efek suara: ", settings.sfx ? "aktif" : "mati"), element("button", {
				className: "secondary",
				onClick: () => setConfirmRestart(true)
			}, "Ulangi pertempuran"), element("button", {
				className: "text-button",
				onClick: () => setConfirmExit(true)
			}, "Tinggalkan pertempuran"), this.state.fullscreenError && element("p", {
				className: "fullscreen-status",
				role: "status"
			}, this.state.fullscreenError))), confirmRestart && !portrait && element(Modal, { title: "Ulangi pertempuran?" }, element("p", null, "Pertempuran dimulai kembali dari wave pertama. Emas dan upgrade tetap aman."), element("div", { className: "modal-actions" }, element("button", {
				className: "secondary",
				onClick: () => setConfirmRestart(false)
			}, "Batal"), element("button", {
				className: "primary",
				onClick: onRestart
			}, "Mulai ulang"))), confirmExit && element(Modal, { title: "Tinggalkan pertempuran?" }, element("p", null, "Progres pertempuran ini tidak disimpan. Emas dan upgrade sebelumnya tetap aman."), element("div", { className: "modal-actions" }, element("button", {
				className: "secondary",
				onClick: () => setConfirmExit(false)
			}, "Tetap di sini"), element("button", {
				className: "primary",
				onClick: onExit
			}, "Kembali ke peta"))), portrait && !confirmExit && element(Modal, { title: "Putar perangkatmu" }, element("div", { className: "tutorial-emblem" }, element(Icon, {
				name: "rotate",
				size: 50
			})), element("p", null, "Medan perang lebih nyaman dalam posisi landscape. Pertempuran sudah dijeda."), element("button", {
				className: "secondary",
				onClick: () => setConfirmExit(true)
			}, "Kembali ke peta"))));
			updateDOM(this.root, view);
			this.hud = new BattleHUD(this);
			if (this.loadedAttempt !== attempt) {
				const initial = this.loadedAttempt === void 0;
				this.loadedAttempt = attempt;
				if (!initial) this.load();
			}
		}
	};
	// src/offline.js
	async function registerOffline(onUpdate) {
		if (isPortableHTML) return;
		// sw.js is no longer shipped in the deployed build; this hook stays for
		// local source builds that still provide one.
		if (!(("serviceWorker" in navigator))) return;
		try {
			const probe = await fetch("sw.js", { method: "HEAD" });
			if (!probe.ok) return;
			const registration = await navigator.serviceWorker.register(`./sw.js`);
			if (registration.waiting) onUpdate();
			registration.addEventListener("updatefound", () => {
				const worker = registration.installing;
				worker?.addEventListener("statechange", () => {
					if (worker.state === "installed" && navigator.serviceWorker.controller) onUpdate();
				});
			});
		} catch {}
	}
	async function downloadOffline(progress) {
		if (isPortableHTML) {
			progress(1, 1);
			return;
		}
		if (!("serviceWorker" in navigator) || false) throw new Error("Mode offline tidak tersedia pada build ini. Gunakan Ekspor/Impor progres untuk berpindah perangkat.");
		const worker = (await new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(/* @__PURE__ */ new Error("Layanan offline belum siap. Periksa koneksi lalu muat ulang.")), 15e3);
			navigator.serviceWorker.ready.then((value) => {
				clearTimeout(timer);
				resolve(value);
			}, (error) => {
				clearTimeout(timer);
				reject(error);
			});
		})).active;
		if (!worker) throw new Error("Layanan offline belum siap. Muat ulang dan coba lagi.");
		return new Promise((resolve, reject) => {
			const channel = new MessageChannel();
			const timer = setTimeout(() => {
				channel.port1.close();
				reject(/* @__PURE__ */ new Error("Unduhan melewati batas waktu. Periksa koneksi lalu coba lagi."));
			}, 18e4);
			channel.port1.onmessage = ({ data }) => {
				if (data.error) {
					clearTimeout(timer);
					channel.port1.close();
					reject(new Error(data.error));
				} else if (data.complete) {
					clearTimeout(timer);
					channel.port1.close();
					resolve();
				} else progress(data.done, data.total);
			};
			worker.postMessage({ type: "DOWNLOAD_OFFLINE" }, [channel.port2]);
		});
	}
	async function activateUpdate() {
		if (isPortableHTML) {
			window.location.reload();
			return;
		}
		const registration = await navigator.serviceWorker.getRegistration();
		if (registration?.waiting) {
			navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
			registration.waiting.postMessage({ type: "ACTIVATE_UPDATE" });
		} else window.location.reload();
	}
	// src/App.js
	var store = new ProgressStore({
		getItem: (key) => window.localStorage.getItem(key),
		setItem: (key, value) => window.localStorage.setItem(key, value),
		removeItem: (key) => window.localStorage.removeItem(key)
	});
	var formatTime = (seconds) => `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
	var nextLevel = (save) => Math.min(10, (save.cleared.length ? Math.max(...save.cleared) : 0) + 1);
	var displayUnitName = (id) => ({
		swordsman: "Prajurit Pedang",
		pony: "Ksatria Poni",
		guardian: "Penjaga Kerajaan",
		druid: "Druid Hutan"
	})[id] || ACTORS[id].name;
	function downloadJSON(value, name) {
		const blob = new Blob([typeof value === "string" ? value : JSON.stringify(value, null, 2)], { type: "application/json" });
		const url = URL.createObjectURL(blob), anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = name;
		anchor.click();
		setTimeout(() => URL.revokeObjectURL(url), 1e3);
	}
	var App = class {
		constructor(root) {
			this.root = root;
			const save = store.load();
			this.state = {
				save,
				screen: "home",
				selected: nextLevel(save),
				unit: "swordsman",
				navigationOpen: false,
				settingsTab: "sound",
				warning: store.warning,
				notice: "",
				confirm: null,
				legacyPrompt: !!store.pendingLegacy,
				result: null,
				battleKey: 0,
				deckSlot: 0,
				collectionTab: "units",
				offlineStatus: "",
				offlineBusy: false,
				updateAvailable: false
			};
			this.saveRef = { current: save };
			this.audio = { current: new AudioManager() };
			const unlockAudio = () => {
				document.removeEventListener("pointerdown", unlockAudio, true);
				document.removeEventListener("keydown", unlockAudio, true);
				this.audio.current.unlock();
			};
			document.addEventListener("pointerdown", unlockAudio, true);
			document.addEventListener("keydown", unlockAudio, true);
			this.importRef = { current: null };
			this.headingRef = { current: null };
			this.render();
			this.motionSignature = this.motionKey();
			registerOffline(() => this.setState("updateAvailable", true));
		}
		setState(name, update) {
			const value = typeof update === "function" ? update(this.state[name]) : update;
			if (Object.is(this.state[name], value)) return;
			this.state[name] = value;
			if (name === "notice") {
				clearTimeout(this.noticeTimer);
				if (value) this.noticeTimer = setTimeout(() => this.setState("notice", ""), 4500);
			}
			if (this.pending) return;
			this.pending = true;
			queueMicrotask(() => {
				this.pending = false;
				const signature = this.motionKey();
				const changed = signature !== this.motionSignature;
				this.motionSignature = signature;
				if (changed && this.state.screen !== "battle") transitionUI(() => this.render(), this.root, this.state.save.settings.reducedMotion, this.previousScreen !== this.state.screen ? 180 : 120);
				else this.render();
			});
		}
		motionKey() {
			const s = this.state;
			return JSON.stringify([
				s.screen,
				s.save.settings.reducedMotion,
				s.navigationOpen,
				s.confirm?.title,
				s.legacyPrompt,
				s.notice,
				s.screen === "collection" || s.screen === "upgrade" || s.screen === "prepare" ? s.unit : null,
				s.screen === "collection" ? s.collectionTab : null,
				s.screen === "settings" ? s.settingsTab : null,
				s.screen === "map" ? s.selected : null
			]);
		}
		render() {
			const { save, screen, selected, unit, navigationOpen, settingsTab, warning, notice, confirm, legacyPrompt, result, battleKey, deckSlot, collectionTab, offlineStatus, offlineBusy, updateAvailable } = this.state;
			const setSave = (value) => this.setState("save", value);
			const setScreen = (value) => this.setState("screen", value);
			const setSelected = (value) => this.setState("selected", value);
			const setUnit = (value) => this.setState("unit", value);
			const setNavigationOpen = (value) => this.setState("navigationOpen", value);
			const setSettingsTab = (value) => this.setState("settingsTab", value);
			const setWarning = (value) => this.setState("warning", value);
			const setNotice = (value) => this.setState("notice", value);
			const setConfirm = (value) => this.setState("confirm", value);
			const setLegacyPrompt = (value) => this.setState("legacyPrompt", value);
			const setResult = (value) => this.setState("result", value);
			const setBattleKey = (value) => this.setState("battleKey", value);
			const setDeckSlot = (value) => this.setState("deckSlot", value);
			const setCollectionTab = (value) => this.setState("collectionTab", value);
			const setOfflineStatus = (value) => this.setState("offlineStatus", value);
			const setOfflineBusy = (value) => this.setState("offlineBusy", value);
			const { saveRef, audio, importRef, headingRef } = this;
			const unlocked = availableUnits(save.cleared), cap = upgradeCap(save.cleared), totalStars = Object.values(save.stars).reduce((a, b) => a + b, 0);
			const commit = (next) => {
				saveRef.current = next;
				setSave(next);
				store.write(next);
				setWarning(store.warning);
			};
			const settings = (s) => commit({
				...saveRef.current,
				settings: s
			});
			const navigate = (to) => {
				setNavigationOpen(false);
				audio.current.unlock();
				if ((to === "upgrade" || to === "prepare") && !UNIT_IDS.includes(unit)) setUnit("swordsman");
				setScreen(to);
			};
			const goMap = () => {
				setSelected(nextLevel(saveRef.current));
				navigate("map");
			};
			const startBattle = () => {
				audio.current.unlock();
				setBattleKey((v) => v + 1);
				setScreen("battle");
			};
			const onResult = (r) => {
				const settlement = settleBattle(saveRef.current, r);
				commit(settlement.save);
				setResult({
					result: r,
					reward: settlement.reward
				});
				setScreen("result");
			};
			const ask = (title, body, label, action) => setConfirm({
				title,
				body,
				label,
				action
			});
			const selectedLevel = LEVELS[selected - 1];
			const unitDef = ACTORS[unit], isAlly = UNIT_IDS.includes(unit), unitLevel = save.upgrades[unit] || 1;
			const canUse = isAlly && unlocked.includes(unit);
			const replaceSlot = (id) => {
				const deck = [...save.deck], previousSlot = deck.indexOf(id);
				if (previousSlot >= 0) [deck[previousSlot], deck[deckSlot]] = [deck[deckSlot], deck[previousSlot]];
				else deck[deckSlot] = id;
				commit({
					...save,
					deck
				});
				setNotice(`${UNITS[id].name} ditempatkan di slot ${deckSlot + 1}.`);
			};
			const importSave = async (file) => {
				if (!file) return;
				try {
					if (file.size > 1e6) throw new Error("File terlalu besar. Gunakan file progres JSON di bawah 1 MB.");
					const value = JSON.parse(await file.text());
					if (value.campaignVersion === "remake-1") {
						const imported = validateSave(value);
						ask("Ganti progres dengan cadangan?", "Progres saat ini akan diganti. Ekspor progres sekarang terlebih dahulu bila ingin menyimpannya.", "Impor progres", () => {
							store.blocked = false;
							commit(imported);
							setNotice("Progres berhasil diimpor.");
							setSelected(nextLevel(imported));
						});
					} else {
						const legacy = archiveLegacy(value);
						ask("Simpan pencapaian game lama?", "Bintang lama disimpan sebagai arsip. Campaign remake memiliki ekonomi baru dan progresnya tetap terpisah.", "Simpan arsip", () => {
							store.blocked = false;
							commit({
								...saveRef.current,
								legacy
							});
							setNotice("Arsip game lama berhasil disimpan.");
						});
					}
				} catch (error) {
					setNotice(error instanceof Error ? error.message : "File progres tidak dapat dibaca.");
				}
				if (importRef.current) importRef.current.value = "";
			};
			const fullscreen = async () => {
				try {
					if (document.fullscreenElement) await document.exitFullscreen();
					else await document.documentElement.requestFullscreen();
				} catch {
					setNotice("Layar penuh tidak tersedia di browser ini.");
				}
			};
			const Header = () => element("header", { className: "site-header" }, element("button", {
				className: "brand",
				onClick: () => navigate("home"),
				"aria-label": "War of Realms, menu utama"
			}, element("span", { className: "brand-mark" }, element(Icon, {
				name: "crown",
				size: 27
			})), element("span", null, "WAR OF REALMS", element("small", null, "ANCIENT KINGDOM"))), (screen === "collection" || screen === "upgrade") && element("button", {
				className: "icon-button navigation-trigger",
				"aria-label": "Buka navigasi",
				"aria-expanded": navigationOpen,
				"aria-controls": "royal-navigation",
				onClick: () => setNavigationOpen((value) => !value)
			}, element(Icon, { name: "menu" })), (screen === "collection" || screen === "upgrade") && navigationOpen && element("nav", {
				id: "royal-navigation",
				"aria-label": "Navigasi utama",
				onKeyDown: (event) => {
					if (event.key === "Escape") setNavigationOpen(false);
				}
			}, element("button", {
				className: screen === "collection" ? "active" : "",
				onClick: () => navigate("collection")
			}, "Koleksi"), element("button", {
				className: screen === "upgrade" ? "active" : "",
				onClick: () => navigate("upgrade")
			}, "Peningkatan")), element("div", { className: "header-actions" }, element("span", { className: "gold-counter" }, element(Icon, { name: "coin" }), save.gold.toLocaleString("id-ID"), element("span", { className: "sr-only" }, " emas")), element("button", {
				className: "icon-button",
				"aria-label": save.settings.music ? "Matikan musik" : "Aktifkan musik",
				onClick: () => {
					audio.current.unlock();
					settings({
						...save.settings,
						music: !save.settings.music
					});
				}
			}, element(Icon, { name: save.settings.music ? "sound" : "mute" })), element("button", {
				className: "icon-button settings-button",
				"aria-label": "Pengaturan",
				onClick: () => navigate("settings")
			}, element(Icon, { name: "settings" }))));
			const PageTitle = ({ title, body }) => element("div", { className: "page-title" }, element("div", null, element("h1", {
				ref: headingRef,
				tabIndex: -1
			}, title), element("p", null, body)), element("button", {
				className: "text-button",
				"aria-label": "Menu utama",
				onClick: () => navigate("home")
			}, element(Icon, {
				name: "back",
				size: 17
			}), element("span", { className: "control-label" }, "KEMBALI")));
			const UnitGrid = ({ mode }) => element("div", { className: "unit-grid" }, (mode === "collection" && collectionTab !== "units" ? Object.keys(ENEMIES).filter((id) => !!ACTORS[id].boss === (collectionTab === "bosses")) : UNIT_IDS).map((id) => {
				const def = ACTORS[id], locked = UNIT_IDS.includes(id) && !unlocked.includes(id);
				return element("button", {
					key: id,
					className: `unit-tile ${unit === id ? "selected" : ""} ${locked ? "locked" : ""}`,
					onClick: () => setUnit(id),
					"aria-pressed": unit === id,
					"aria-label": `${def.name} ${locked ? `Selesaikan sektor ${def.unlock}` : def.role}`
				}, element(Portrait, { id }), element("span", { className: "unit-tile-name" }, element("span", { className: "unit-name-label" }, mode === "prepare" ? def.name : displayUnitName(id)), locked && element(Icon, {
					name: "lock",
					size: 14
				})), element("small", null, locked ? `Selesaikan sektor ${def.unlock}` : mode === "upgrade" ? `Tingkat ${save.upgrades[id]}` : def.role), save.deck.includes(id) && element("span", { className: "in-deck" }, "Squad"));
			}));
			const UnitDetail = ({ mode }) => element("aside", { className: "unit-detail" }, element("div", { className: "unit-stage" }, element(Portrait, {
				id: unit,
				large: true,
				animated: !save.settings.reducedMotion
			}), element("span", { className: "stage-line" })), element("div", { className: "detail-copy" }, element("span", { className: "role-label" }, element(Icon, { name: "shield" }), " Peran: ", unitDef.role), element("div", { className: "detail-title" }, element(Portrait, { id: unit }), element("h2", null, mode === "prepare" ? unitDef.name : displayUnitName(unit))), element("p", null, unitDef.description), mode === "upgrade" && element("h3", { className: "attribute-heading" }, element(Icon, { name: "shield" }), " Atribut unit"), mode !== "collection" && element("dl", { className: "unit-stats" }, element("div", null, element("dt", null, "HP"), element("dd", null, Math.round(unitDef.hp * (isAlly ? 1 + .08 * (unitLevel - 1) : 1)))), element("div", null, element("dt", null, unitDef.heal ? "Pemulihan" : "Damage"), element("dd", null, Math.round((unitDef.heal || unitDef.damage) * (isAlly ? 1 + .08 * (unitLevel - 1) : 1)))), element("div", null, element("dt", null, isAlly ? "Mana" : "Jangkauan"), element("dd", null, isAlly ? unitDef.cost : unitDef.range))), mode === "collection" && element("ul", { className: "unit-traits" }, element("li", null, element(Icon, { name: "sword" }), unitDef.heal ? "Memulihkan pasukan di sekitar" : unitDef.range > 60 ? "Serangan jarak jauh" : "Serangan jarak dekat"), element("li", null, element(Icon, { name: "shield" }), unitDef.armor > 0 ? "Armor menahan damage fisik" : unitDef.magic ? "Sihir menembus armor lawan" : unitDef.hp >= 200 ? "Melindungi garis depan" : "Perlu perlindungan pasukan depan"), element("li", null, element(Icon, { name: "flag" }), unitDef.role)), !canUse && isAlly && element("p", { className: "locked-message" }, element(Icon, { name: "lock" }), "Terbuka setelah sektor ", unitDef.unlock, "."), mode === "collection" && element("div", { className: `unit-status ${canUse || !isAlly ? "open" : ""}` }, element(Icon, { name: canUse || !isAlly ? "check" : "lock" }), " Status:", " ", isAlly ? canUse ? "Terbuka" : "Terkunci" : "Teridentifikasi"), mode === "prepare" && canUse && element("button", {
				className: "primary full",
				onClick: () => replaceSlot(unit)
			}, "Pasang di slot ", deckSlot + 1, element(Icon, { name: "check" })), mode === "upgrade" && canUse && element(Fragment, null, element("h3", { className: "attribute-heading" }, element(Icon, { name: "sword" }), " Peningkatan berikutnya"), element("div", { className: "upgrade-preview" }, unitLevel < cap ? element(Fragment, null, element("span", null, "Tingkat ", unitLevel, " → ", unitLevel + 1), element("strong", null, "HP ", Math.round(unitDef.hp * (1 + .08 * (unitLevel - 1))), " →", " ", Math.round(unitDef.hp * (1 + .08 * unitLevel))), element("span", null, unitDef.heal ? "Pemulihan" : "Damage", " ", Math.round((unitDef.heal || unitDef.damage) * (1 + .08 * (unitLevel - 1))), " ", "→", " ", Math.round((unitDef.heal || unitDef.damage) * (1 + .08 * unitLevel)))) : element("span", null, "Batas peningkatan saat ini tercapai.")), element("button", {
				className: "primary full",
				disabled: unitLevel >= cap || save.gold < UPGRADE_COSTS[unitLevel - 1],
				onClick: () => {
					commit(buyUpgrade(saveRef.current, unit));
					audio.current.play("correct");
				}
			}, element(Icon, { name: "coin" }), unitLevel >= cap ? "Tingkat maksimum saat ini" : `Tingkatkan · ${UPGRADE_COSTS[unitLevel - 1]} emas`), unitLevel < cap && save.gold < UPGRADE_COSTS[unitLevel - 1] && element("small", { className: "subtle" }, "Kumpulkan emas dari kemenangan campaign."))));
			const view = element("div", { className: `app screen-${screen}` }, screen !== "battle" && screen !== "home" && Header(), warning && element("div", {
				className: "storage-warning",
				role: "status"
			}, warning, screen !== "settings" && screen !== "battle" && element("button", { onClick: () => navigate("settings") }, "Kelola progres")), screen === "home" && element("main", { className: "home-screen" }, element("img", {
				className: "home-landscape",
				src: assetURL("assets/royal-ui/gate.webp"),
				alt: "",
				width: "1881",
				height: "836",
				fetchPriority: "high"
			}), element("div", { className: "home-scrim" }), element("div", { className: "home-content" }, element("div", { className: "royal-rule" }, element("span", null), element(Icon, {
				name: "crown",
				size: 30
			}), element("span", null)), element("h1", {
				ref: headingRef,
				tabIndex: -1
			}, "War of", element("br", null), element("span", null, "Realms")), element("p", { className: "home-subtitle" }, "Ancient Kingdom"), element("p", { className: "home-description" }, "Pimpin pasukanmu.", element("br", null), "Rebut kembali tanah kerajaan."), element("div", { className: "home-cta" }, element("button", {
				className: "primary large-button",
				onClick: goMap,
				"aria-label": save.cleared.length ? "Lanjutkan perjalanan" : "Mulai perjalanan"
			}, element("span", { className: "home-button-copy" }, "PLAY"), element("span", { className: "home-legacy-copy" }, save.cleared.length ? "Lanjutkan perjalanan" : "Mulai perjalanan")), element("button", {
				className: "secondary large-button",
				onClick: () => navigate("collection"),
				"aria-label": "Lihat pasukan"
			}, "MENU"), element("button", {
				className: "secondary large-button",
				onClick: () => navigate("settings"),
				"aria-label": "Pengaturan"
			}, "SETTING")), element("div", { className: "home-meta" }, element("span", null, element(Icon, {
				name: "flag",
				size: 15
			}), "10 wilayah untuk direbut"), element("span", null, element(Icon, {
				name: "shield",
				size: 15
			}), "Strategi satu jalur"))), element("div", { className: "home-companion" }, element(Portrait, {
				id: "swordsman",
				large: true
			}), element(Portrait, {
				id: "archer",
				large: true
			}), element(Portrait, {
				id: "mage",
				large: true
			})), element("div", { className: "campaign-preview" }, element("div", { className: "preview-emblem" }, element(Icon, {
				name: "flag",
				size: 27
			})), element("div", null, element("small", null, "Perjalanan berikutnya · Sektor ", nextLevel(save)), element("strong", null, LEVELS[nextLevel(save) - 1].name), element("span", null, save.cleared.length, "/10 wilayah direbut · ", totalStars, "/30 bintang")), element("button", {
				className: "icon-button",
				onClick: goMap,
				"aria-label": "Buka peta perjalanan"
			}, element(Icon, { name: "arrow" }))), element("footer", { className: "home-footer" }, element("span", null, "Kerajaan menunggu pemimpinnya."), element("span", null, "EDISI REMAKE · v0.2.0"))), screen === "map" && element("main", { className: "page map-page" }, element(PageTitle, {
				title: "Peta kerajaan",
				body: "Satu wilayah, satu langkah menuju takhta."
			}), element("div", { className: "map-layout" }, element("section", {
				className: "kingdom-map",
				"aria-label": "Pilih wilayah campaign"
			}, element("div", { className: "map-illustration" }), element("div", { className: "map-compass" }, element(Icon, {
				name: "crown",
				size: 36
			}), element("span", null, "Tanah Mahkota")), element("svg", {
				className: "map-path",
				viewBox: "0 0 1000 500",
				preserveAspectRatio: "none",
				"aria-hidden": "true"
			}, element("path", { d: "M100 355 300 305 500 365 700 305 900 340 900 135 700 175 500 115 300 160 100 110" })), element("div", { className: "map-nodes" }, LEVELS.map((l, i) => {
				const open = l.id === 1 || save.cleared.includes(l.id - 1), completed = save.cleared.includes(l.id);
				const points = [
					[88, 17],
					[68, 25],
					[48, 35],
					[20, 44],
					[61, 49],
					[90, 64],
					[73, 81],
					[55, 87],
					[34, 83],
					[12, 83]
				];
				return element("button", {
					key: l.id,
					className: `map-node ${selected === l.id ? "selected" : ""} ${completed ? "completed" : ""}`,
					style: {
						left: `${points[i][0]}%`,
						top: `${points[i][1]}%`
					},
					disabled: !open,
					onClick: () => setSelected(l.id),
					"aria-label": `Sektor ${l.id}, ${l.name}${open ? "" : ", terkunci"}`,
					"aria-pressed": selected === l.id
				}, element("span", { className: "node-disc" }, l.id, !open && element("span", { className: "node-lock" }, element(Icon, {
					name: "lock",
					size: 16
				}))), element("span", { className: "node-name" }, "SEKTOR ", l.id), element(Stars, {
					count: save.stars[l.id] || 0,
					size: 12
				}), element("span", { className: "node-status" }, !open ? "Terkunci" : completed ? "Selesai" : selected === l.id ? "Dipilih" : "Tersedia"));
			})), element("div", { className: "map-legend" }, element("span", null, element("i", null), "Wilayah terbuka"), element("span", null, element(Icon, {
				name: "lock",
				size: 12
			}), "Terkunci"), element("span", null, totalStars, "/30 bintang"))), element("aside", { className: "sector-detail" }, element("img", {
				className: "sector-preview",
				src: assetURL(`assets/levels/level-${selected}.webp`),
				alt: `Medan ${selectedLevel.name}`,
				width: "2172",
				height: "724"
			}), element("span", { className: "region-label" }, selectedLevel.region), element("div", { className: "sector-number" }, String(selected).padStart(2, "0")), element("h2", null, selectedLevel.name), element(Stars, {
				count: save.stars[selected] || 0,
				size: 24
			}), element("p", null, selectedLevel.brief), element("dl", null, element("div", null, element("dt", null, "Gelombang"), element("dd", null, selectedLevel.waves.length)), element("div", null, element("dt", null, save.cleared.includes(selected) ? "Status" : "Hadiah pertama"), element("dd", null, save.cleared.includes(selected) ? "Telah direbut" : `${firstReward(selected)} emas`))), element("div", { className: "tactic-note" }, element(Icon, {
				name: "book",
				size: 18
			}), element("p", null, selectedLevel.tip)), element("button", {
				className: "primary full",
				onClick: () => {
					setUnit(save.deck[0]);
					navigate("prepare");
				}
			}, "Siapkan pasukan", element(Icon, { name: "arrow" }))))), screen === "prepare" && element("main", { className: "page" }, element(PageTitle, {
				title: "Siapkan pasukan",
				body: `${selectedLevel.name} · ${selectedLevel.tip}`
			}), element("section", { className: "squad-strip" }, element("div", null, element("h2", null, "Squad pertempuran"), element("p", null, "Pilih slot, lalu pasang unit.")), element("div", { className: "squad-slots" }, save.deck.map((id, i) => element("button", {
				key: i,
				className: deckSlot === i ? "selected" : "",
				onClick: () => {
					setDeckSlot(i);
					setUnit(id);
				},
				"aria-label": `Slot ${i + 1}: ${UNITS[id].name}`,
				"aria-pressed": deckSlot === i
			}, element("kbd", null, i + 1), element(Portrait, { id }), element("span", null, UNITS[id].name)))), element("button", {
				className: "primary",
				onClick: startBattle
			}, "Mulai pertempuran", element(Icon, { name: "sword" }))), element("div", { className: "collection-layout" }, element("section", null, element("div", { className: "section-heading" }, element("h2", null, "Pasukan tersedia"), element("button", {
				className: "text-button",
				onClick: () => navigate("upgrade")
			}, "Tingkatkan pasukan", element(Icon, {
				name: "arrow",
				size: 16
			}))), element(UnitGrid, { mode: "prepare" }), element("details", { className: "enemy-preview" }, element("summary", null, "Ancaman wilayah"), [...new Set(selectedLevel.waves.flatMap((w) => w.enemies))].map((id) => element("div", { key: id }, element(Portrait, { id }), element("span", null, element("strong", null, ENEMIES[id].name), element("small", null, ENEMIES[id].description)))))), element(UnitDetail, { mode: "prepare" }))), screen === "collection" && element("main", { className: "page" }, element(PageTitle, {
				title: "Koleksi",
				body: "Kenali pasukanmu. Pelajari kelemahan lawan."
			}), element("div", {
				className: "tab-bar",
				role: "tablist",
				"aria-label": "Jenis koleksi"
			}, element("button", {
				role: "tab",
				"aria-label": `Pasukan kerajaan ${unlocked.length}/7`,
				"aria-selected": collectionTab === "units",
				onClick: () => {
					setCollectionTab("units");
					setUnit("swordsman");
				}
			}, element(Icon, {
				name: "sword",
				size: 34
			}), " Pasukan", " ", element("span", null, unlocked.length, "/7")), element("button", {
				role: "tab",
				"aria-selected": collectionTab === "enemies",
				onClick: () => {
					setCollectionTab("enemies");
					setUnit("slime");
				}
			}, element(Icon, {
				name: "shield",
				size: 34
			}), " Musuh ", element("span", null, "3")), element("button", {
				role: "tab",
				"aria-selected": collectionTab === "bosses",
				onClick: () => {
					setCollectionTab("bosses");
					setUnit("croc");
				}
			}, element(Icon, {
				name: "crown",
				size: 34
			}), " Boss ", element("span", null, "2"))), element("div", { className: "collection-layout" }, element("section", null, element(UnitGrid, { mode: "collection" }), element("button", {
				className: "primary collection-prepare",
				onClick: () => navigate("prepare")
			}, element(Icon, { name: "sword" }), " SIAPKAN PASUKAN")), element(UnitDetail, { mode: "collection" }))), screen === "upgrade" && element("main", { className: "page" }, element(PageTitle, {
				title: "Peningkatan",
				body: "Perkuat pasukan dan benteng dengan emas hasil pertempuran."
			}), element("div", { className: "upgrade-summary" }, element("span", null, element(Icon, {
				name: "coin",
				size: 25
			}), element("strong", null, save.gold.toLocaleString("id-ID")), " emas tersedia"), element("span", null, "Batas saat ini: tingkat ", cap, "/5"), element("button", {
				className: "text-button",
				disabled: !Object.values(save.upgrades).some((v) => v > 1),
				onClick: () => ask("Atur ulang peningkatan?", "Semua tingkat unit dan benteng kembali ke 1. Seluruh emas yang dipakai untuk upgrade dikembalikan.", "Kembalikan emas", () => {
					commit(resetUpgrades(saveRef.current));
					setNotice("Alokasi direset. Emas telah dikembalikan.");
				})
			}, "Atur ulang alokasi")), element("div", { className: "collection-layout" }, element("section", null, element(UnitGrid, { mode: "upgrade" }), element("div", { className: "castle-upgrade" }, element("div", { className: "castle-icon" }, element(Icon, {
				name: "shield",
				size: 36
			})), element("div", null, element("h3", null, "Benteng kerajaan", " ", element("small", null, "Tingkat ", save.upgrades.castle)), element("p", null, "HP", " ", Math.round(1200 * (1 + .1 * (save.upgrades.castle - 1))), save.upgrades.castle < cap && ` → ${Math.round(1200 * (1 + .1 * save.upgrades.castle))}`)), element("button", {
				className: "secondary",
				disabled: save.upgrades.castle >= cap || save.gold < UPGRADE_COSTS[save.upgrades.castle - 1],
				onClick: () => commit(buyUpgrade(saveRef.current, "castle"))
			}, save.upgrades.castle >= cap ? "Batas tercapai" : `${UPGRADE_COSTS[save.upgrades.castle - 1]} emas`, element(Icon, {
				name: "arrow",
				size: 17
			}))), element("p", { className: "subtle" }, "Batas tingkat naik setelah sektor 3, 6, dan 9. Upgrade tidak mengubah biaya mana atau peran pasukan."), element("button", {
				className: "text-button",
				onClick: () => navigate("prepare")
			}, element(Icon, {
				name: "back",
				size: 16
			}), "Kembali ke persiapan")), element(UnitDetail, { mode: "upgrade" }))), screen === "settings" && element("main", { className: "page settings-page" }, element(PageTitle, {
				title: "Pengaturan",
				body: "Sesuaikan pengalaman bermain dan kelola progres lokal."
			}), element("div", {
				className: "settings-tabs",
				role: "tablist",
				"aria-label": "Kategori pengaturan"
			}, [
				["sound", "Suara & tampilan"],
				["progress", "Progres & offline"],
				["controls", "Kontrol"],
				["about", "Tentang game"]
			].map(([id, label]) => element("button", {
				key: id,
				id: `settings-tab-${id}`,
				role: "tab",
				"aria-selected": settingsTab === id,
				"aria-controls": `settings-panel-${id}`,
				onClick: () => setSettingsTab(id)
			}, label))), element("div", { className: "settings-grid" }, element("section", {
				className: "settings-panel",
				id: "settings-panel-sound",
				role: "tabpanel",
				"aria-labelledby": "settings-tab-sound",
				hidden: settingsTab !== "sound"
			}, element("h2", null, "Suara & tampilan"), [
				[
					"music",
					"Musik",
					"Melodi ambient kerajaan."
				],
				[
					"sfx",
					"Efek suara",
					"Respons summon, serangan, dan hasil."
				],
				[
					"reducedMotion",
					"Kurangi gerakan",
					"Mengurangi efek dan menghentikan animasi dekoratif."
				]
			].map(([key, label, body]) => element("label", {
				className: "setting-row",
				key
			}, element("span", null, element("strong", null, label), element("small", null, body)), element("input", {
				type: "checkbox",
				checked: save.settings[key],
				onChange: (e) => {
					audio.current.unlock();
					settings({
						...save.settings,
						[key]: e.target.checked
					});
				}
			}), element("span", {
				className: "setting-switch",
				"aria-hidden": "true"
			}, element(Icon, { name: save.settings[key] ? "sound" : "mute" }), " ", save.settings[key] ? "AKTIF" : "NONAKTIF"))), element("button", {
				className: "secondary",
				onClick: fullscreen
			}, element(Icon, { name: "expand" }), "Layar penuh"), element("button", {
				className: "text-button",
				onClick: () => {
					settings({
						...save.settings,
						tutorialDone: false
					});
					setSelected(1);
					navigate("prepare");
				}
			}, "Ulangi tutorial sektor pertama")), element("section", {
				className: "settings-panel",
				id: "settings-panel-progress",
				role: "tabpanel",
				"aria-labelledby": "settings-tab-progress",
				hidden: settingsTab !== "progress"
			}, element("h2", null, "Progres & offline"), element("p", null, isPortableHTML ? "Paket HTML dapat dimainkan tanpa server atau internet. Simpan seluruh folder game. Ekspor progres sebelum pindah perangkat atau browser." : "Progres tersimpan di browser ini. Unduh cadangan sebelum pindah perangkat atau menghapus data browser."), element("div", { className: "settings-buttons" }, element("button", {
				className: "secondary",
				onClick: () => downloadJSON(save, "war-of-realms-save.json")
			}, element(Icon, { name: "download" }), "Ekspor progres"), element("button", {
				className: "secondary",
				onClick: () => importRef.current?.click()
			}, "Impor progres / arsip lama"), store.blocked && element("button", {
				className: "secondary",
				onClick: () => downloadJSON(store.original(), "war-of-realms-original.json")
			}, "Ekspor data asli"), element("input", {
				className: "sr-only",
				ref: importRef,
				type: "file",
				accept: "application/json,.json",
				"aria-label": "File progres JSON",
				onChange: (e) => void importSave(e.target.files?.[0])
			}), element("button", {
				className: "secondary",
				disabled: offlineBusy || isPortableHTML,
				onClick: async () => {
					setOfflineBusy(true);
					setOfflineStatus("Menyiapkan unduhan…");
					try {
						await downloadOffline((done, total) => setOfflineStatus(`Mengunduh ${done}/${total} berkas…`));
						setOfflineStatus("Siap offline. Seluruh campaign tersedia di perangkat ini.");
					} catch (e) {
						setOfflineStatus(e instanceof Error ? e.message : "Unduhan gagal. Coba lagi saat terhubung.");
					} finally {
						setOfflineBusy(false);
					}
				}
			}, element(Icon, { name: "download" }), isPortableHTML ? "Paket HTML tersedia offline" : offlineBusy ? "Mengunduh…" : "Unduh untuk offline")), offlineStatus && element("p", { role: "status" }, offlineStatus), updateAvailable && element("button", {
				className: "primary",
				onClick: () => void activateUpdate().catch(() => setNotice("Pembaruan belum siap. Periksa koneksi dan coba lagi."))
			}, "Muat versi terbaru"), element("button", {
				className: "danger-text",
				onClick: () => ask("Reset seluruh progres remake?", "Level, emas, upgrade, dan pengaturan remake akan direset. Data game lama pada key terpisah tidak dihapus.", "Reset progres", () => {
					store.reset();
					commit(freshSave());
					setSelected(1);
					setNotice("Progres remake direset.");
				})
			}, "Reset progres remake"), save.legacy && element("div", { className: "legacy-archive" }, element("h3", null, "Arsip game sebelumnya"), element("p", null, "Level terbuka: ", save.legacy.maxLevel, " · Bintang:", " ", Object.values(save.legacy.stars).reduce((a, b) => a + b, 0)))), element("section", {
				className: "settings-panel keyboard-panel",
				id: "settings-panel-controls",
				role: "tabpanel",
				"aria-labelledby": "settings-tab-controls",
				hidden: settingsTab !== "controls"
			}, element("h2", null, "Kontrol keyboard"), element("table", { className: "keyboard-table" }, element("tbody", null, [
				["1–5", "Summon"],
				["Q / E", "Kuis"],
				["F / R", "Skill"],
				["Space / Esc", "Jeda"],
				["← / →", "Kamera"],
				["A–D atau 1–4", "Jawaban kuis"]
			].map(([key, action]) => element("tr", { key }, element("th", { scope: "row" }, key), element("td", null, action)))))), element("section", {
				className: "settings-panel credits-panel",
				id: "settings-panel-about",
				role: "tabpanel",
				"aria-labelledby": "settings-tab-about",
				hidden: settingsTab !== "about"
			}, element("h2", null, "Tentang remake"), element("p", null, "War of Realms: Ancient Kingdom · v0.2.0"), element("p", null, "Game asli: manxx991. Aset visual berasal dari koleksi proyek pengguna. Audio ambient dan efek dihasilkan oleh synthesizer lokal; game tidak mengirim data pemain ke server."), element("p", { className: "subtle" }, "Konten kuis adalah latihan umum, bukan penilaian akademik. Kredit dan status aset tersedia pada dokumentasi proyek.")))), screen === "battle" && element(Battle, {
				key: battleKey,
				onRestart: startBattle,
				level: selected,
				save,
				onResult,
				onExit: goMap,
				onTutorial: () => settings({
					...saveRef.current.settings,
					tutorialDone: true
				}),
				audio: audio.current,
				settings: save.settings,
				onSettings: settings
			}), screen === "result" && result && element("main", { className: `result-screen ${result.result.won ? "victory" : "defeat"}` }, element("img", {
				src: assetURL("assets/background/bg-battle-midground.webp"),
				alt: "",
				className: "result-background",
				width: "1881",
				height: "836"
			}), element("div", { className: "result-content" }, element("div", { className: "result-emblem" }, element(Icon, {
				name: result.result.won ? "crown" : "shield",
				size: 52
			})), element("h1", {
				ref: headingRef,
				tabIndex: -1
			}, result.result.won ? result.result.level === 10 ? "Takhta kembali direbut" : "Wilayah berhasil direbut" : "Pasukan perlu berkumpul kembali"), element("p", null, LEVELS[result.result.level - 1].name), result.result.won && element(Stars, {
				count: result.result.stars,
				size: 44
			}), element("div", { className: "result-stats" }, element("div", null, element("span", null, "Benteng tersisa"), element("strong", null, Math.round(result.result.hpRatio * 100), "%")), element("div", null, element("span", null, "Durasi simulasi"), element("strong", null, formatTime(result.result.seconds))), element("div", null, element("span", null, "Pasukan dipanggil"), element("strong", null, result.result.summoned)), element("div", null, element("span", null, "Kuis benar"), element("strong", null, result.result.questions ? `${result.result.correct}/${result.result.questions}` : "Tidak digunakan"))), result.result.won ? element("div", { className: "reward-summary" }, element(Icon, {
				name: "coin",
				size: 25
			}), element("strong", null, "+", result.reward.total, " emas"), element("span", null, result.reward.first ? "Kemenangan pertama" : "Kemenangan ulang", " ", result.reward.base, " · Bintang baru ", result.reward.stars)) : element("p", { className: "defeat-tip" }, LEVELS[result.result.level - 1].tip, " Coba susunan pasukan lain atau kunjungi Balai Peningkatan."), result.reward.first && [3, 6].includes(result.result.level) && element("div", { className: "unlock-notice" }, element(Icon, { name: "check" }), result.result.level === 3 ? "Guardian" : "Druid", " terbuka di Koleksi. Batas upgrade juga meningkat."), element("div", { className: "result-actions" }, element("button", {
				className: "secondary",
				onClick: goMap
			}, "Kembali ke peta"), element("button", {
				className: "primary",
				onClick: () => {
					if (result.result.won && selected < 10) setSelected(selected + 1);
					navigate("prepare");
				}
			}, result.result.won && selected < 10 ? "Siapkan sektor berikutnya" : "Atur squad & coba lagi", element(Icon, { name: "arrow" }))))), notice && element("div", {
				className: "toast",
				role: "status"
			}, element(Icon, {
				name: "flag",
				size: 18
			}), notice, element("button", {
				"aria-label": "Tutup pemberitahuan",
				onClick: () => setNotice("")
			}, element(Icon, {
				name: "close",
				size: 16
			}))), confirm && element(Modal, { title: confirm.title }, element("p", null, confirm.body), element("div", { className: "modal-actions" }, element("button", {
				className: "secondary",
				onClick: () => setConfirm(null)
			}, "Batal"), element("button", {
				className: "primary",
				onClick: () => {
					confirm.action();
					setConfirm(null);
				}
			}, confirm.label))), legacyPrompt && element(Modal, { title: "Pencapaian lama ditemukan" }, element("p", null, "Remake memakai campaign dan ekonomi baru. Simpan level dan bintang sebelumnya sebagai arsip; perjalanan baru dimulai dari sektor 1. Data asli tetap disimpan."), element("div", { className: "modal-actions" }, element("button", {
				className: "secondary",
				onClick: () => {
					setLegacyPrompt(false);
					store.blocked = true;
					setWarning("Arsip lama belum dimigrasikan. Progres sementara dapat diekspor dari Pengaturan.");
				}
			}, "Nanti"), element("button", {
				className: "primary",
				onClick: () => {
					commit({
						...save,
						legacy: store.pendingLegacy
					});
					store.pendingLegacy = void 0;
					setLegacyPrompt(false);
				}
			}, "Simpan arsip & mulai"))));
			updateDOM(this.root, view);
			if (screen !== "battle") this.audio.current.setScene(screen === "result" && result ? result.result.won ? "victory" : "defeat" : "lobby");
			if (this.configuredSettings !== save.settings) {
				this.audio.current.configure(save.settings);
				document.documentElement.dataset.motion = save.settings.reducedMotion ? "reduced" : "full";
				this.configuredSettings = save.settings;
			}
			if (this.previousScreen !== screen || this.previousSector !== selected) {
				document.title = (screen === "home" ? "Ancient Kingdom" : screen === "battle" ? LEVELS[selected - 1].name : {
					map: "Peta Kerajaan",
					prepare: "Persiapan Pasukan",
					collection: "Koleksi",
					upgrade: "Balai Peningkatan",
					settings: "Pengaturan",
					result: "Hasil Pertempuran"
				}[screen]) + " · War of Realms";
				if (!document.querySelector("[role=\"dialog\"]")) headingRef.current?.focus();
				window.scrollTo(0, 0);
				this.previousScreen = screen;
				this.previousSector = selected;
			}
		}
	};
	// src/main.js
	new App(document.getElementById("root"));
})();
