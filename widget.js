// Mon matin — widget pour l'écran d'accueil (appli Scriptable)
// Météo + carburant le moins cher autour de toi (stations en rupture déjà exclues).
// Réglages modifiables :
const CARBURANT = "gazole"   // gazole, e10, sp95, sp98, e85, gplc
const RAYON_KM = 10          // 5, 10, 15 ou 20
const POSITION_SECOURS = { lat: 49.1193, lon: 6.1757 } // Metz, si la position n'est pas disponible
const APPLI = "https://dje057.github.io/Mon-Matin/"

const NOMS = { gazole: "Gazole", e10: "SP95-E10", sp95: "SP95", sp98: "SP98", e85: "E85", gplc: "GPL" }
const DS = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records"

async function position() {
  try {
    Location.setAccuracyToHundredMeters()
    const l = await Location.current()
    return { lat: l.latitude, lon: l.longitude }
  } catch (e) { return POSITION_SECOURS }
}
async function charger(url) { const r = new Request(url); r.timeoutInterval = 20; return await r.loadJSON() }
function distance(a, b) {
  const R = 6371, r = x => x * Math.PI / 180
  const dl = r(b.lat - a.lat), dn = r(b.lon - a.lon)
  const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dn / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
const PETITS = ["de", "du", "des", "la", "le", "les", "et", "d", "l", "sur", "en", "aux", "au"]
function titre(s) { return String(s || "").toLowerCase().replace(/[a-zàâäéèêëîïôöùûüç]+/g, (w, i) => i > 0 && PETITS.includes(w) ? w : w[0].toUpperCase() + w.slice(1)) }
const prix = n => n.toFixed(3).replace(".", ",")
const km = d => d < 1 ? Math.round(d * 1000) + " m" : d.toFixed(1).replace(".", ",") + " km"
function symbole(code, jour) {
  if (code <= 1) return jour ? "sun.max.fill" : "moon.stars.fill"
  if (code == 2) return jour ? "cloud.sun.fill" : "cloud.moon.fill"
  if (code == 3) return "cloud.fill"
  if (code <= 48) return "cloud.fog.fill"
  if (code >= 95) return "cloud.bolt.rain.fill"
  if ((code >= 71 && code <= 77) || code == 85 || code == 86) return "cloud.snow.fill"
  return "cloud.rain.fill"
}
const TEMPS = { 0: "Dégagé", 1: "Dégagé", 2: "Éclaircies", 3: "Couvert", 45: "Brouillard", 48: "Brouillard", 51: "Bruine", 53: "Bruine", 55: "Bruine", 56: "Bruine verglaçante", 57: "Bruine verglaçante", 61: "Pluie", 63: "Pluie", 65: "Forte pluie", 66: "Pluie verglaçante", 67: "Pluie verglaçante", 71: "Neige", 73: "Neige", 75: "Forte neige", 77: "Neige", 80: "Averses", 81: "Averses", 82: "Averses", 85: "Neige", 86: "Neige", 95: "Orage", 96: "Orage", 99: "Orage" }

// ---------- données ----------
const pos = await position()
let stations = []
try {
  const where = `within_distance(geom, geom'POINT(${pos.lon.toFixed(5)} ${pos.lat.toFixed(5)})', ${RAYON_KM}km) and ${CARBURANT}_prix > 0`
  const j = await charger(DS + "?where=" + encodeURIComponent(where) + "&order_by=" + encodeURIComponent(CARBURANT + "_prix asc") + "&limit=3")
  stations = (j.results || []).map(x => {
    const g = x.geom || {}
    let p = Number(x[CARBURANT + "_prix"]); if (p > 10) p = p / 1000
    return { adr: titre(x.adresse), ville: titre(x.ville), prix: p, d: g.lat != null ? distance(pos, { lat: Number(g.lat), lon: Number(g.lon) }) : null }
  })
} catch (e) {}
let meteo = null
try {
  meteo = await charger(`https://api.open-meteo.com/v1/forecast?latitude=${pos.lat.toFixed(3)}&longitude=${pos.lon.toFixed(3)}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_min,temperature_2m_max&forecast_days=2&timezone=Europe%2FParis`)
} catch (e) {}

// ---------- dessin ----------
const BLANC = Color.white(), VERT = new Color("#6dffa8"), JAUNE = new Color("#ffd166"), DOUX = new Color("#ffffff", 0.75)
const w = new ListWidget()
const fond = new LinearGradient()
fond.colors = [new Color("#2d0b3f"), new Color("#8e1f5e"), new Color("#e8553a")]
fond.locations = [0, 0.55, 1]
fond.startPoint = new Point(0, 0); fond.endPoint = new Point(1, 1)
w.backgroundGradient = fond
w.url = APPLI
w.setPadding(14, 16, 14, 16)
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000)
const famille = config.widgetFamily || "medium"

function texte(pile, t, font, couleur, lignes) { const x = pile.addText(t); x.font = font; x.textColor = couleur || BLANC; if (lignes) x.lineLimit = lignes; x.minimumScaleFactor = 0.6; return x }

function blocMeteo(pile, grand) {
  if (!meteo || !meteo.current) { texte(pile, "Météo indisponible", Font.mediumSystemFont(12), DOUX); return }
  const c = meteo.current, d = meteo.daily
  const ligne = pile.addStack(); ligne.centerAlignContent()
  const img = ligne.addImage(SFSymbol.named(symbole(c.weather_code, c.is_day)).image)
  img.imageSize = new Size(grand ? 30 : 22, grand ? 30 : 22); img.tintColor = JAUNE
  ligne.addSpacer(6)
  texte(ligne, Math.round(c.temperature_2m) + "°", Font.boldRoundedSystemFont(grand ? 34 : 24))
  texte(pile, TEMPS[c.weather_code] || "", Font.semiboldSystemFont(12), BLANC, 1)
  const tmin = Math.min(d.temperature_2m_min[0], d.temperature_2m_min[1])
  texte(pile, Math.round(d.temperature_2m_min[0]) + "° / " + Math.round(d.temperature_2m_max[0]) + "°", Font.mediumSystemFont(11), DOUX)
  if (tmin <= 1) { pile.addSpacer(3); texte(pile, "⚠︎ Verglas possible", Font.boldSystemFont(11), JAUNE, 1) }
}
function blocCarburant(pile, n) {
  texte(pile, (NOMS[CARBURANT] || CARBURANT).toUpperCase() + " LE MOINS CHER", Font.boldSystemFont(10), DOUX, 1)
  if (!stations.length) { pile.addSpacer(4); texte(pile, "Prix indisponibles", Font.mediumSystemFont(13)); return }
  const s = stations[0]
  const l = pile.addStack(); l.bottomAlignContent()
  texte(l, prix(s.prix), Font.boldMonospacedSystemFont(famille == "small" ? 26 : 30), VERT)
  l.addSpacer(2); texte(l, "€", Font.boldSystemFont(14), VERT)
  texte(pile, s.adr, Font.semiboldSystemFont(12), BLANC, 1)
  texte(pile, s.ville + (s.d != null ? " · " + km(s.d) : ""), Font.mediumSystemFont(11), DOUX, 1)
  for (const o of stations.slice(1, n)) {
    pile.addSpacer(4)
    const r = pile.addStack(); r.centerAlignContent()
    texte(r, prix(o.prix) + " €", Font.boldMonospacedSystemFont(12), BLANC)
    r.addSpacer(6)
    texte(r, o.adr + (o.d != null ? " · " + km(o.d) : ""), Font.mediumSystemFont(11), DOUX, 1)
  }
}

if (famille == "small") {
  blocMeteo(w, false)
  w.addSpacer()
  blocCarburant(w, 1)
} else if (famille == "large") {
  texte(w, "Mon matin", Font.heavySystemFont(18))
  w.addSpacer(8); blocMeteo(w, true)
  w.addSpacer(14); blocCarburant(w, 3)
  w.addSpacer()
} else {
  const h = w.addStack()
  const g = h.addStack(); g.layoutVertically(); blocMeteo(g, true)
  h.addSpacer()
  const dr = h.addStack(); dr.layoutVertically(); blocCarburant(dr, 2)
}
const maj = new Date()
w.addSpacer(4)
texte(w, "Mis à jour à " + maj.getHours() + " h " + String(maj.getMinutes()).padStart(2, "0"), Font.mediumSystemFont(9), DOUX)

if (config.runsInWidget) Script.setWidget(w)
else await w.presentMedium()
Script.complete()
