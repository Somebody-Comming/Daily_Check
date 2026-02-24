const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');

// 确保 data 目录存在
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- 数据文件读写工具 ---
function getConfigPath() { return path.join(DATA_DIR, 'config.json'); }
function getLogPath() { return path.join(DATA_DIR, 'log.json'); }
function getTodayPath() { return path.join(DATA_DIR, 'today.json'); }

function readJSON(filepath, fallback) {
  try { return JSON.parse(fs.readFileSync(filepath, 'utf-8')); }
  catch { return fallback; }
}
function writeJSON(filepath, data) {
  fs.writeFileSync(filepath, JSON.stringify(data, null, 2), 'utf-8');
}

// 默认配置
const DEFAULT_CONFIG = {
  password: '123456',
  tasks: ['语文摘抄', '体育锻炼', '英语单词背诵', '作文书阅读十页']
};

function getConfig() {
  const cfg = readJSON(getConfigPath(), null);
  if (!cfg) { writeJSON(getConfigPath(), DEFAULT_CONFIG); return DEFAULT_CONFIG; }
  return cfg;
}

// --- 每日重置逻辑 ---
function todayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function nowStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}

function getTodayData() {
  const today = todayStr();
  const data = readJSON(getTodayPath(), null);
  if (!data || data.date !== today) {
    // 归档旧数据
    if (data && data.date) {
      archiveDay(data);
    }
    // 新建今日数据
    const config = getConfig();
    const newData = {
      date: today,
      tasks: config.tasks.map(name => ({ name, checked: false })),
    };
    writeJSON(getTodayPath(), newData);
    return newData;
  }
  return data;
}

function archiveDay(dayData) {
  const log = readJSON(getLogPath(), []);
  log.push(dayData);
  writeJSON(getLogPath(), log);
}

// --- API 路由 ---

// 获取今日打卡状态
app.get('/api/today', (req, res) => {
  res.json(getTodayData());
});

// 打卡 / 取消打卡
app.post('/api/toggle', (req, res) => {
  const { taskIndex } = req.body;
  const data = getTodayData();
  if (taskIndex < 0 || taskIndex >= data.tasks.length) {
    return res.status(400).json({ error: '无效的任务索引' });
  }
  const task = data.tasks[taskIndex];
  task.checked = !task.checked;
  const action = task.checked ? '完成打卡' : '取消打卡';
  if (!data.events) data.events = [];
  data.events.push({ action, task: task.name, time: nowStr() });
  writeJSON(getTodayPath(), data);
  res.json(data);
});

// 获取任务配置
app.get('/api/config', (req, res) => {
  const config = getConfig();
  res.json({ tasks: config.tasks });
});

// 编辑任务（需要密码）
app.post('/api/config', (req, res) => {
  const { password, tasks } = req.body;
  const config = getConfig();
  if (password !== config.password) {
    return res.status(403).json({ error: '密码错误' });
  }
  if (!Array.isArray(tasks) || tasks.length === 0) {
    return res.status(400).json({ error: '任务列表不能为空' });
  }
  config.tasks = tasks.map(t => String(t).trim()).filter(Boolean);
  writeJSON(getConfigPath(), config);
  res.json({ ok: true, tasks: config.tasks });
});

// 修改密码
app.post('/api/password', (req, res) => {
  const { oldPassword, newPassword } = req.body;
  const config = getConfig();
  if (oldPassword !== config.password) {
    return res.status(403).json({ error: '旧密码错误' });
  }
  if (!newPassword || newPassword.length < 4) {
    return res.status(400).json({ error: '新密码至少4位' });
  }
  config.password = newPassword;
  writeJSON(getConfigPath(), config);
  res.json({ ok: true });
});

// 查询历史记录
app.get('/api/history', (req, res) => {
  const log = readJSON(getLogPath(), []);
  const today = getTodayData();
  // 返回所有记录（含今天）
  const all = [...log, today];
  // 支持按日期筛选 ?date=2026-02-24
  const { date } = req.query;
  if (date) {
    const filtered = all.filter(d => d.date === date);
    return res.json(filtered);
  }
  res.json(all);
});

app.listen(PORT, () => {
  console.log(`每日打卡系统已启动: http://localhost:${PORT}`);
});
