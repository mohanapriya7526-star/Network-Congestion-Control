/**
 * ============================================================


 *  LEAKY BUCKET NETWORK CONGESTION SIMULATOR
 *  script.js — Frontend JavaScript (Vanilla)
 * ============================================================
 *  Handles:
 *    - All API calls to Node.js backend via fetch()
 *    - Real-time UI updates (bucket, stats, log, packets)
 *    - Auto-run simulation loop
 *    - Animations and visual feedback
 * ============================================================
 */
// ─── Configuration
const API = window.location.origin;
// Speed table: slider value → milliseconds between steps
const SPEED_MAP = { 1: 2000, 2: 1200, 3: 700, 4: 350, 5: 150 };
// ─── State
let autoInterval = null;       // setInterval handle for auto-run
let isAutoRunning = false;
let isInitialized = false;
let maxSeenGenerated = 1;      // for stat bar scaling
// ─── DOM references
const el = id => document.getElementById(id);
// ─── Helpers: input values
const getBucketCapacity = () => parseInt(el('bucketCapacity').value) || 15;
const getLeakRate       = () => parseInt(el('leakRate').value) || 3;
const getPacketCount    = () => parseInt(el('packetCount').value) || 5;
const getPacketSize     = () => parseInt(el('packetSize').value) || 1;
// ─── Speed slider label
el('speedSlider').addEventListener('input', function () {
  el('speedVal').textContent = this.value + '×';
  if (isAutoRunning) restartAutoRun();
});


//
//  API CALLS
//
/** POST helper */
async function post(endpoint, body = {}) {
  try {
    const res  = await fetch(`${API}${endpoint}`, {
      method : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body   : JSON.stringify(body),
    });
    return await res.json();
  } catch (err) {
    showToast('Cannot reach server. Is npm start running?', 'error');
    return null;
  }
}
/** Initialize simulation */
async function apiInit() {
  const data = await post('/simulate/init', {
    bucketCapacity: getBucketCapacity(),
    leakRate      : getLeakRate(),
  });
  if (!data) return;
  if (!data.success) { showToast(data.error, 'error'); return; }
  isInitialized = true;
  stopAutoRun();
  setButtonStates(true);
  setStatus('running');
  clearVisuals();
  updateAll(data);
  showToast('Real-time congestion system initialized!', 'success');
}
/** Add packets manually */
async function apiAdd() {
  if (!isInitialized) return;
  const data = await post('/simulate/add', {
    count: getPacketCount(),
    size : getPacketSize(),
  });
  if (!data || !data.success) return;


  updateAll(data);
  renderArrivals(data.accepted, data.dropped);
}
/** Leak packets */
async function apiLeak() {
  if (!isInitialized) return;
  const data = await post('/simulate/leak');
  if (!data || !data.success) return;
  updateAll(data);
  if (data.transmitted && data.transmitted.length > 0) {
    renderTransmitted(data.transmitted);
    triggerLeakAnim();
  }
}
/** One full step (add + leak) */
async function apiStep() {
  if (!isInitialized) return;
  const data = await post('/simulate/step', {
    count: getPacketCount(),
    size : getPacketSize(),
  });
  if (!data || !data.success) return;
  updateAll(data);
  renderArrivals(data.accepted, data.dropped);
  if (data.transmitted && data.transmitted.length > 0) {
    renderTransmitted(data.transmitted);
    triggerLeakAnim();
  }
  renderStepSummary(data.stepSummary);
}
/** Random traffic burst */
async function apiRandom() {
  if (!isInitialized) return;
  const data = await post('/simulate/random');
  if (!data || !data.success) return;
  updateAll(data);
  renderArrivals(data.accepted, data.dropped);
  if (data.transmitted && data.transmitted.length > 0) {
    renderTransmitted(data.transmitted);
    triggerLeakAnim();
  }
  renderStepSummary(data.stepSummary);
}
/** Reset everything */
async function apiReset() {


  stopAutoRun();
  isInitialized = false;
  const data = await post('/simulate/reset');
  setButtonStates(false);
  setStatus('idle');
  clearVisuals();
  if (data) updateAll(data);
  showToast('System reset completed.', 'info');
}
//
//  AUTO-RUN
//
function toggleAuto() {
  if (isAutoRunning) stopAutoRun();
  else startAutoRun();
}
function startAutoRun() {
  if (!isInitialized) return;
  isAutoRunning = true;
  el('btnAuto').classList.add('running');
  el('btnAuto').innerHTML = '<span class="btn-icon">⏸</span> Pause';
  el('btnStep').disabled = true;
  const delay = SPEED_MAP[el('speedSlider').value] || 700;
  autoInterval = setInterval(() => apiStep(), delay);
}
function stopAutoRun() {
  isAutoRunning = false;
  clearInterval(autoInterval);
  autoInterval = null;
  const btn = el('btnAuto');
  btn.classList.remove('running');
  btn.innerHTML = '<span class="btn-icon">⏯</span> Real-Time Run';
  if (isInitialized) el('btnStep').disabled = false;
}
function restartAutoRun() {
  clearInterval(autoInterval);
  const delay = SPEED_MAP[el('speedSlider').value] || 700;
  autoInterval = setInterval(() => apiStep(), delay);
}
//


//  UI UPDATE FUNCTIONS
//
/** Main update: called after every API response */
function updateAll(data) {
  if (!data) return;
  updateBucket(data);
  updateStats(data.stats, data.lossPercent, data.fillPercent, data.bucketCapacity);
  updateLog(data.log);
  el('stepBadge').textContent = `Step ${data.stepNumber}`;
  el('labelCap').textContent  = `CAP: ${data.bucketCapacity}`;
  el('labelRate').textContent = `RATE: ${data.leakRate}/step`;
}
/** Update bucket visual */
function updateBucket(data) {
  const used     = data.usedCapacity || 0;
  const cap      = data.bucketCapacity || 1;
  const pct      = Math.min(100, Math.round((used / cap) * 100));
  const fillBar  = el('bucketFillBar');
  const levelTxt = el('bucketLevelText');
  fillBar.style.height = pct + '%';
  levelTxt.textContent = `${used}/${cap}`;
  // Color threshold
  fillBar.className = 'bucket-fill-bar';
  if (pct >= 90) fillBar.classList.add('crit');
  else if (pct >= 60) fillBar.classList.add('warn');
  // Render mini packet squares inside bucket
  const bp = el('bucketPackets');
  bp.innerHTML = '';
  const numDots = Math.min(used, 30); // max 30 dots
  for (let i = 0; i < numDots; i++) {
    const d = document.createElement('div');
    d.className = 'bucket-pkt';
    if (pct >= 90) d.style.background = 'var(--red)';
    else if (pct >= 60) d.style.background = 'var(--yellow)';
    bp.appendChild(d);
  }
  el('bucketLevelText').textContent = `${used}/${cap}`;
}
/** Update all stats numbers + bars */
function updateStats(stats, lossPercent, fillPercent) {


  if (!stats) return;
  maxSeenGenerated = Math.max(maxSeenGenerated, stats.totalGenerated || 1);
  animateNum('statGen',  stats.totalGenerated  || 0);
  animateNum('statAcc',  stats.totalAccepted   || 0);
  animateNum('statDrop', stats.totalDropped    || 0);
  animateNum('statTx',   stats.totalTransmitted|| 0);
  // Bar widths (relative to totalGenerated)
  const base = maxSeenGenerated;
  setBarWidth('barGen',  stats.totalGenerated   / base * 100);
  setBarWidth('barAcc',  stats.totalAccepted    / base * 100);
  setBarWidth('barDrop', stats.totalDropped     / base * 100);
  setBarWidth('barTx',   stats.totalTransmitted / base * 100);
  // Loss meter
  const lp = parseFloat(lossPercent) || 0;
  el('lossPct').textContent   = lp.toFixed(1) + '%';
  el('lossFill').style.width  = Math.min(lp, 100) + '%';
  // Fill meter
  const fp = parseFloat(fillPercent) || 0;
  el('fillPct').textContent   = fp + '%';
  el('fillFill').style.width  = fp + '%';
}
/** Set stat bar width */
function setBarWidth(id, pct) {
  el(id).style.width = Math.min(Math.max(pct, 0), 100) + '%';
}
/** Pop animation on stat number */
function animateNum(id, val) {
  const node = el(id);
  if (node.textContent !== String(val)) {
    node.textContent = val;
    node.classList.remove('pulse-num');
    void node.offsetWidth;
    node.classList.add('pulse-num');
  }
}
/** Render incoming & dropped packets to side lanes */
function renderArrivals(accepted = [], dropped = []) {
  const incoming = el('incomingLane');
  // Clear placeholder
  const ph = incoming.querySelector('.empty-hint');


  if (ph) ph.remove();
  // Show accepted
  accepted.forEach(pkt => {
    const d = makePktEl(pkt, 'accepted');
    incoming.insertBefore(d, incoming.firstChild);
  });
  // Show dropped
  const dLane = el('droppedLane');
  const dPh   = dLane.querySelector('.empty-hint');
  if (dPh) dPh.remove();
  dropped.forEach(pkt => {
    const d = makePktEl(pkt, 'dropped');
    dLane.insertBefore(d, dLane.firstChild);
  });
  // Trim
  trimLane(incoming, 10);
  trimLane(dLane, 10);
}
/** Render transmitted packets */
function renderTransmitted(transmitted = []) {
  const lane = el('txLane');
  const ph   = lane.querySelector('.empty-hint');
  if (ph) ph.remove();
  transmitted.forEach(pkt => {
    const d = makePktEl(pkt, 'tx');
    lane.insertBefore(d, lane.firstChild);
  });
  trimLane(lane, 12);
}
/** Create a packet display element */
function makePktEl(pkt, type) {
  const d = document.createElement('div');
  d.className = `pkt pkt-${type === 'tx' ? 'tx' : type === 'accepted' ? 'accepted' :
'dropped'}`;
  const dot    = document.createElement('span'); dot.className = 'pkt-dot';
  const pid    = document.createElement('span'); pid.textContent = pkt.pid || pkt.id;
  const sizeEl = document.createElement('span'); sizeEl.className = 'pkt-size';
sizeEl.textContent = `×${pkt.size}`;
  d.appendChild(dot); d.appendChild(pid); d.appendChild(sizeEl);
  return d;
}


/** Keep lane to max N children */
function trimLane(lane, max) {
  while (lane.children.length > max) lane.removeChild(lane.lastChild);
}
/** Render per-step summary banner */
function renderStepSummary(summary) {
  if (!summary) return;
  el('sumArrived').textContent  = summary.arrived  ?? '—';
  el('sumAccepted').textContent = summary.accepted ?? '—';
  el('sumDropped').textContent  = summary.dropped  ?? '—';
  el('sumTx').textContent       = summary.transmitted ?? '—';
}
/** Update bucket count in summary */
function updateSumBucket(used) {
  el('sumBucket').textContent = used ?? '—';
}
/** Trigger leak drip animation */
function triggerLeakAnim() {
  const stream = el('leakStream');
  stream.classList.add('active');
  setTimeout(() => stream.classList.remove('active'), 900);
}
/** Render event log */
function updateLog(logs) {
  if (!logs || logs.length === 0) return;
  const console_ = el('logConsole');
  const ph = console_.querySelector('.log-placeholder');
  if (ph) ph.remove();
  // Rebuild top N
  console_.innerHTML = '';
  logs.forEach(entry => {
    const row = document.createElement('div');
    row.className = `log-entry log-${entry.type}`;
    row.innerHTML = `
      <span class="log-time">${entry.time}</span>
      <span class="log-step">S${entry.step}</span>
      <span class="log-msg">${entry.message}</span>
    `;
    console_.appendChild(row);
  });
}
/** Clear log panel */
function clearLog() {


  el('logConsole').innerHTML = '<div class="log-placeholder">Log cleared.</div>';
}
/** Clear all visual panels */
function clearVisuals() {
  el('incomingLane').innerHTML  = '<div class="empty-hint">No packets yet</div>';
  el('droppedLane').innerHTML   = '<div class="empty-hint">No dropped packets</div>';
  el('txLane').innerHTML        = '<div class="empty-hint">No transmitted packets</div>';
  el('bucketPackets').innerHTML = '';
  el('bucketFillBar').style.height = '0%';
  el('bucketLevelText').textContent = '0 / 0';
  el('labelCap').textContent  = 'CAP: —';
  el('labelRate').textContent = 'RATE: —/step';
  el('stepBadge').textContent = 'Step 0';
  el('sumArrived').textContent = el('sumAccepted').textContent =
  el('sumDropped').textContent = el('sumTx').textContent =
  el('sumBucket').textContent  = '—';
  el('lossPct').textContent = '0.0%';
  el('lossFill').style.width = '0%';
  el('fillPct').textContent = '0%';
  el('fillFill').style.width = '0%';
  ['statGen','statAcc','statDrop','statTx'].forEach(id => el(id).textContent = '0');
  ['barGen','barAcc','barDrop','barTx'].forEach(id => el(id).style.width = '0%');
  maxSeenGenerated = 1;
  el('leakStream').classList.remove('active');
}
//
//  UI HELPERS
//
/** Enable/disable action buttons */
function setButtonStates(active) {
  ['btnAdd','btnLeak','btnStep','btnAuto','btnRandom'].forEach(id => {
    el(id).disabled = !active;
  });
}
/** Status pill */
function setStatus(status) {
  const pill = el('statusPill');
  pill.className = 'status-pill';
  if (status === 'running') { pill.textContent = 'Running'; pill.classList.add('running'); }
  else if (status === 'done') { pill.textContent = 'Done';  pill.classList.add('done'); }
  else { pill.textContent = 'Idle'; }


}
/** Theory collapse toggle */
function toggleTheory() {
  const body = el('theoryBody');
  const icon = el('theoryIcon');
  body.classList.toggle('collapsed');
  icon.classList.toggle('open', !body.classList.contains('collapsed'));
}
/** Toast notifications */
function showToast(message, type = 'info') {
  const wrap  = el('toastWrap');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  wrap.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}
// ─── On page load: check server connection
window.addEventListener('DOMContentLoaded', async () => {
  try {
    const res  = await fetch(`${API}/simulate/state`);
    const data = await res.json();
    // If server has an active sim, restore it
    if (data.initialized) {
      isInitialized = true;
      setButtonStates(true);
      setStatus('running');
      updateAll(data);
    }
    showToast('Connected to server ✓', 'success');
  } catch (e) {
    showToast('Server offline — run: npm start', 'error');
  }
});
