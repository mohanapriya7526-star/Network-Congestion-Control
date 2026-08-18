const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(__dirname));

const sim = {
  initialized: false,
  bucketCapacity: 15,
  leakRate: 3,
  bucket: [],
  stepNumber: 0,
  nextId: 1,
  stats: { totalGenerated: 0, totalAccepted: 0, totalDropped: 0, totalTransmitted: 0 },
  log: []
};

function now() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function addLog(type, message) {
  sim.log.unshift({ time: now(), step: sim.stepNumber, type, message });
  sim.log = sim.log.slice(0, 80);
}

function snapshot(extra = {}) {
  const usedCapacity = sim.bucket.reduce((sum, p) => sum + p.size, 0);
  const lossPercent = sim.stats.totalGenerated
    ? ((sim.stats.totalDropped / sim.stats.totalGenerated) * 100).toFixed(1)
    : '0.0';
  const fillPercent = sim.bucketCapacity
    ? Math.round((usedCapacity / sim.bucketCapacity) * 100)
    : 0;

  return {
    success: true,
    initialized: sim.initialized,
    bucketCapacity: sim.bucketCapacity,
    leakRate: sim.leakRate,
    usedCapacity,
    stepNumber: sim.stepNumber,
    stats: { ...sim.stats },
    lossPercent,
    fillPercent,
    log: sim.log,
    ...extra
  };
}

function requireInit(res) {
  if (!sim.initialized) {
    res.status(400).json({ success: false, error: 'Initialize the simulation first.' });
    return false;
  }
  return true;
}

function createPacket(size) {
  const id = sim.nextId++;
  return { id, pid: `P${String(id).padStart(3, '0')}`, size };
}

function addPackets(count, size) {
  const accepted = [];
  const dropped = [];
  for (let i = 0; i < count; i++) {
    const packet = createPacket(size);
    sim.stats.totalGenerated++;
    const used = sim.bucket.reduce((sum, p) => sum + p.size, 0);
    if (used + size <= sim.bucketCapacity) {
      sim.bucket.push(packet);
      accepted.push(packet);
      sim.stats.totalAccepted++;
      addLog('accept', `${packet.pid} accepted into bucket (size ${size})`);
    } else {
      dropped.push(packet);
      sim.stats.totalDropped++;
      addLog('drop', `${packet.pid} dropped — bucket overflow`);
    }
  }
  return { accepted, dropped };
}

function leakPackets() {
  const transmitted = [];
  let remaining = sim.leakRate;
  while (sim.bucket.length && remaining > 0) {
    const packet = sim.bucket[0];
    if (packet.size <= remaining) {
      sim.bucket.shift();
      transmitted.push(packet);
      remaining -= packet.size;
      sim.stats.totalTransmitted++;
      addLog('transmit', `${packet.pid} transmitted (size ${packet.size})`);
    } else {
      break;
    }
  }
  return transmitted;
}

function fullStep(count, size) {
  sim.stepNumber++;
  const { accepted, dropped } = addPackets(count, size);
  const transmitted = leakPackets();
  return { accepted, dropped, transmitted, stepSummary: {
    arrived: count,
    accepted: accepted.length,
    dropped: dropped.length,
    transmitted: transmitted.length
  }};
}

app.get('/simulate/state', (req, res) => {
  res.json(snapshot());
});

app.post('/simulate/init', (req, res) => {
  const bucketCapacity = Math.max(1, Math.min(200, Number(req.body.bucketCapacity) || 15));
  const leakRate = Math.max(1, Math.min(100, Number(req.body.leakRate) || 3));
  sim.initialized = true;
  sim.bucketCapacity = bucketCapacity;
  sim.leakRate = leakRate;
  sim.bucket = [];
  sim.stepNumber = 0;
  sim.nextId = 1;
  sim.stats = { totalGenerated: 0, totalAccepted: 0, totalDropped: 0, totalTransmitted: 0 };
  sim.log = [];
  addLog('init', `Simulation initialized — capacity ${bucketCapacity}, leak rate ${leakRate}/step`);
  res.json(snapshot());
});

app.post('/simulate/add', (req, res) => {
  if (!requireInit(res)) return;
  const count = Math.max(1, Math.min(50, Number(req.body.count) || 5));
  const size = Math.max(1, Math.min(10, Number(req.body.size) || 1));
  const result = addPackets(count, size);
  res.json(snapshot(result));
});

app.post('/simulate/leak', (req, res) => {
  if (!requireInit(res)) return;
  sim.stepNumber++;
  const transmitted = leakPackets();
  res.json(snapshot({ transmitted }));
});

app.post('/simulate/step', (req, res) => {
  if (!requireInit(res)) return;
  const count = Math.max(1, Math.min(50, Number(req.body.count) || 5));
  const size = Math.max(1, Math.min(10, Number(req.body.size) || 1));
  res.json(snapshot(fullStep(count, size)));
});

app.post('/simulate/random', (req, res) => {
  if (!requireInit(res)) return;
  const count = Math.floor(Math.random() * 10) + 1;
  const size = Math.floor(Math.random() * 3) + 1;
  res.json(snapshot(fullStep(count, size)));
});

app.post('/simulate/reset', (req, res) => {
  sim.initialized = false;
  sim.bucket = [];
  sim.stepNumber = 0;
  sim.nextId = 1;
  sim.stats = { totalGenerated: 0, totalAccepted: 0, totalDropped: 0, totalTransmitted: 0 };
  sim.log = [];
  res.json(snapshot());
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Network Congestion Control System running at http://localhost:${PORT}`);
});
