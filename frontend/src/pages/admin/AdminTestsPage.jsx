import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";

const EMPTY_QUESTION = () => ({
  question_text: "",
  option_a: "",
  option_b: "",
  option_c: "",
  option_d: "",
  correct_option: "A",
  explanation: "",
});

export function AdminTestsPage() {
  const { publicSettings } = usePublicSettings();
  const { showToast } = useToast();

  const [tests, setTests] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    class_name: "10th",
    subject: "Mathematics",
    title: "",
    description: "",
    duration_minutes: 15,
    allow_untimed_mode: true,
    marks_per_question: 1,
    negative_marks: 0,
    is_published: true,
  });

  const [questions, setQuestions] = useState([EMPTY_QUESTION()]);

  const loadTests = useCallback(async () => {
    const res = await apiRequest("/api/admin/tests");
    setTests(res.tests || []);
  }, []);

  useEffect(() => {
    loadTests().catch(() => {});
  }, [loadTests]);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      class_name: "10th",
      subject: "Mathematics",
      title: "",
      description: "",
      duration_minutes: 15,
      allow_untimed_mode: true,
      marks_per_question: 1,
      negative_marks: 0,
      is_published: true,
    });
    setQuestions([EMPTY_QUESTION()]);
  };

  const startEdit = async (id) => {
    try {
      const data = await apiRequest(`/api/admin/tests/${id}`);
      setEditingId(id);
      setForm({
        class_name: data.test.class_name,
        subject: data.test.subject,
        title: data.test.title,
        description: data.test.description || "",
        duration_minutes: data.test.duration_minutes,
        allow_untimed_mode: Boolean(data.test.allow_untimed_mode),
        marks_per_question: data.test.marks_per_question,
        negative_marks: data.test.negative_marks,
        is_published: Boolean(data.test.is_published),
      });
      setQuestions(
        data.questions?.length
          ? data.questions.map((q) => ({
              question_text: q.question_text,
              option_a: q.option_a,
              option_b: q.option_b,
              option_c: q.option_c,
              option_d: q.option_d,
              correct_option: q.correct_option,
              explanation: q.explanation || "",
            }))
          : [EMPTY_QUESTION()]
      );
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        duration_minutes: Number(form.duration_minutes),
        marks_per_question: Number(form.marks_per_question),
        negative_marks: Number(form.negative_marks),
        questions,
      };
      if (editingId) {
        await apiRequest(`/api/admin/tests/${editingId}`, {
          method: "PUT",
          body: payload,
        });
        showToast("Mock test updated!", "success");
      } else {
        await apiRequest("/api/admin/tests", {
          method: "POST",
          body: payload,
        });
        showToast("Mock test published!", "success");
      }
      resetForm();
      await loadTests();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiRequest(`/api/admin/tests/${id}`, { method: "DELETE" });
      showToast("Mock test deleted", "info");
      if (editingId === id) resetForm();
      await loadTests();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const updateQuestion = (idx, field, value) => {
    setQuestions((prev) =>
      prev.map((q, i) => (i === idx ? { ...q, [field]: value } : q))
    );
  };

  return (
    <DashboardLayout
      title="MCQ Test Builder"
      subtitle="Create & Manage Timed/Untimed Mock Tests with Answer Keys & Explanations"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
        {/* Builder Form */}
        <form onSubmit={handleSave} className="lg:col-span-7 sn-card p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
              <ClipboardCheck className="h-4 w-4" />
              <span>{editingId ? "Edit MCQ Test" : "Create New MCQ Test"}</span>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-[#A8A29E] hover:text-[#F5F3EF]"
              >
                + New Test
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Class *
              </label>
              <select
                value={form.class_name}
                onChange={(e) => setForm({ ...form, class_name: e.target.value })}
                className="sn-input"
              >
                {(publicSettings.valid_classes || []).map((cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Subject *
              </label>
              <input
                type="text"
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className="sn-input"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
              Test Title *
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Quadratic Equations Board Mock Test"
              className="sn-input"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Duration (mins, 0=Untimed)
              </label>
              <input
                type="number"
                min={0}
                value={form.duration_minutes}
                onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
                className="sn-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Marks / Q
              </label>
              <input
                type="number"
                min={1}
                value={form.marks_per_question}
                onChange={(e) => setForm({ ...form, marks_per_question: e.target.value })}
                className="sn-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Negative Marks
              </label>
              <input
                type="number"
                min={0}
                step="0.25"
                value={form.negative_marks}
                onChange={(e) => setForm({ ...form, negative_marks: e.target.value })}
                className="sn-input"
              />
            </div>
          </div>

          {/* Questions */}
          <div className="space-y-4 pt-2 border-t border-[#D4AF37]/20">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#E6C25A]">
                Questions ({questions.length})
              </span>
              <button
                type="button"
                onClick={() => setQuestions((prev) => [...prev, EMPTY_QUESTION()])}
                className="sn-btn-outline text-xs py-1.5 px-3"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Question
              </button>
            </div>

            {questions.map((q, idx) => (
              <div key={idx} className="sn-card-inset p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#E6C25A]">Question {idx + 1}</span>
                  {questions.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setQuestions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-xs text-[#F87171] hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  required
                  value={q.question_text}
                  onChange={(e) => updateQuestion(idx, "question_text", e.target.value)}
                  placeholder="Enter MCQ question..."
                  className="sn-input text-sm"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={q.option_a}
                    onChange={(e) => updateQuestion(idx, "option_a", e.target.value)}
                    placeholder="Option A"
                    className="sn-input text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={q.option_b}
                    onChange={(e) => updateQuestion(idx, "option_b", e.target.value)}
                    placeholder="Option B"
                    className="sn-input text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={q.option_c}
                    onChange={(e) => updateQuestion(idx, "option_c", e.target.value)}
                    placeholder="Option C"
                    className="sn-input text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={q.option_d}
                    onChange={(e) => updateQuestion(idx, "option_d", e.target.value)}
                    placeholder="Option D"
                    className="sn-input text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[#A8A29E] mb-1">
                      Correct Answer
                    </label>
                    <select
                      value={q.correct_option}
                      onChange={(e) => updateQuestion(idx, "correct_option", e.target.value)}
                      className="sn-input text-xs py-2"
                    >
                      <option value="A">Option A</option>
                      <option value="B">Option B</option>
                      <option value="C">Option C</option>
                      <option value="D">Option D</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[#A8A29E] mb-1">
                      Solution Explanation (Shown in Results)
                    </label>
                    <input
                      type="text"
                      value={q.explanation}
                      onChange={(e) => updateQuestion(idx, "explanation", e.target.value)}
                      placeholder="Step-by-step reason why this option is correct"
                      className="sn-input text-xs py-2"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button type="submit" disabled={saving} className="w-full sn-btn-gold text-xs sm:text-sm">
            <Save className="h-4 w-4" />
            {saving ? "Saving Test..." : editingId ? "Update Mock Test" : "Publish Mock Test"}
          </button>
        </form>

        {/* Existing Tests List */}
        <div className="lg:col-span-5 sn-card p-6 space-y-4 h-fit">
          <h3 className="text-base font-bold text-[#F5F3EF]">
            Published Mock Tests ({tests.length})
          </h3>
          <div className="space-y-3">
            {tests.map((t) => (
              <div
                key={t.id}
                className="sn-card-inset p-4 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#E6C25A]">
                    Class {t.class_name} • {t.subject}
                  </div>
                  <div className="font-bold text-sm text-[#F5F3EF] truncate mt-0.5">
                    {t.title}
                  </div>
                  <div className="text-[11px] text-[#A8A29E] mt-1">
                    {t.question_count} Qs •{" "}
                    {t.duration_minutes > 0 ? `${t.duration_minutes} mins` : "Untimed"} •{" "}
                    {t.attempt_count} attempts
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(t.id)}
                    className="sn-btn-outline text-xs py-1.5 px-2.5"
                    aria-label="Edit Test"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(t.id)}
                    className="rounded-xl bg-[#2A1215] border border-[#F87171]/35 p-1.5 text-[#F87171]"
                    aria-label="Delete Test"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
