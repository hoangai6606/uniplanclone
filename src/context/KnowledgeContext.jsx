// F17–F19: hồ sơ kiến thức cá nhân, tách khỏi AppContext để không làm phình trạng thái chung.
// - Bài đã duyệt của chính người dùng → tự bóc tách 2–3 khái niệm (không cần thao tác).
// - Chỉ chạy khi tài khoản còn gói Plus (billing/user_<uid>); hết hạn thì chỉ xem.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./AppContext.jsx";
import { billingWorkspaceId, canUse, effectivePlan } from "../lib/plans.js";
import { buildNodes, mergeNodes, prerequisiteHits, knowledgeStats } from "../lib/knowledge.js";
import { dueNodes, gradeNode, masteryLabel, masteryScore, MAX_QUESTIONS } from "../lib/review.js";
import { todayStr } from "../lib/date.js";
import { nowIso } from "../lib/utils.js";

const KnowledgeContext = createContext(null);
const MAX_NODES = 500;
const BATCH = 5;

export function KnowledgeProvider({ children }) {
  const { backend, user, projects, tasksByProject, notify } = useApp();
  const [nodes, setNodes] = useState([]);
  const [meta, setMeta] = useState(null);
  const [sub, setSub] = useState(null);
  const [loading, setLoading] = useState(true);
  const busy = useRef(false);

  const plan = useMemo(() => effectivePlan(sub), [sub]);
  const allowed = canUse("knowledge_graph", plan);

  useEffect(() => {
    if (!backend?.watchGroupPlan || !user?.id) { setSub(null); return undefined; }
    return backend.watchGroupPlan(billingWorkspaceId("user", user.id), setSub);
  }, [backend, user?.id]);

  useEffect(() => {
    if (!backend?.watchKnowledge || !user?.id) {
      setNodes([]); setMeta(null); setLoading(false);
      return undefined;
    }
    setLoading(true);
    const un1 = backend.watchKnowledge(user.id, list => { setNodes(list); setLoading(false); }, () => setLoading(false));
    const un2 = backend.watchKnowledgeMeta(user.id, setMeta, () => setMeta({ tasks: {} }));
    return () => { un1(); un2(); };
  }, [backend, user?.id]);

  // Tự bóc tách khi mở ứng dụng: bài đã duyệt, giao cho chính mình, chưa xử lý.
  useEffect(() => {
    if (!allowed || loading || !meta || !user?.id || !backend?.addKnowledgeNodes) return;
    if (busy.current || nodes.length >= MAX_NODES) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const done = meta.tasks || {};
    const pending = [];
    for (const project of projects || []) {
      for (const task of tasksByProject[project.id] || []) {
        if (task.assigneeId === user.id && task.status === "approved" && !done[task.id]) pending.push({ task, project });
      }
    }
    if (!pending.length) return;
    busy.current = true;
    (async () => {
      const patch = {};
      try {
        for (const { task, project } of pending.slice(0, BATCH)) {
          const fresh = buildNodes({ task, project, today: todayStr(), now: nowIso() });
          const { added } = mergeNodes(nodes, fresh);
          if (added.length) {
            await backend.addKnowledgeNodes(user.id, added);
            setNodes(prev => [...prev, ...added]);
          }
          patch[task.id] = { at: nowIso(), concepts: added.length };
        }
        await backend.saveKnowledgeMeta(user.id, { tasks: { ...(meta.tasks || {}), ...patch } });
        setMeta(prev => ({ ...(prev || {}), tasks: { ...((prev || {}).tasks || {}), ...patch } }));
      } catch { /* mất mạng hoặc hết hạn gói: thử lại lần mở sau */ }
      finally { busy.current = false; }
    })();
  }, [allowed, loading, meta, nodes, projects, tasksByProject, user?.id, backend]);

  const grade = useCallback(async (node, correct) => {
    if (!node?.id || !user?.id || !backend?.saveKnowledgeNode) return;
    const patch = gradeNode(node, correct, { today: todayStr(), now: nowIso() });
    try {
      await backend.saveKnowledgeNode(user.id, node.id, patch);
      setNodes(prev => prev.map(n => (n.id === node.id ? { ...n, ...patch } : n)));
      notify(correct ? "Đã ghi nhận. Hẹn bạn mốc ôn tiếp theo." : "Đã ghi nhận. Khái niệm này sẽ học lại từ mốc đầu.", correct ? "success" : "info");
    } catch (e) {
      notify(e?.message || "Chưa lưu được kết quả ôn.", "error");
    }
  }, [backend, notify, user?.id]);

  const prerequisiteFor = useCallback((task, project) => {
    if (!allowed || !task || !project) return [];
    return prerequisiteHits(nodes, { task, project, limit: 2 });
  }, [allowed, nodes]);

  const due = useMemo(() => (allowed ? dueNodes(nodes, todayStr(), MAX_QUESTIONS) : []), [allowed, nodes]);
  const mastery = useMemo(() => masteryScore(nodes), [nodes]);
  const stats = useMemo(() => knowledgeStats(nodes), [nodes]);

  const value = {
    nodes, meta, plan, allowed, loading, due, mastery,
    masteryLabel: masteryLabel(mastery),
    stats, grade, prerequisiteFor
  };
  return <KnowledgeContext.Provider value={value}>{children}</KnowledgeContext.Provider>;
}

export function useKnowledge() {
  const ctx = useContext(KnowledgeContext);
  if (!ctx) throw new Error("useKnowledge phải nằm trong KnowledgeProvider");
  return ctx;
}
