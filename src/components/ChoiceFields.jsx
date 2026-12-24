import React, { useState } from 'react';

// Choice inputs shared by the registration form and the assessment survey.
//
// Two kinds of choice carry a text box on their own line:
//   - an option listed in `textOptions` (indexes into `options`), e.g.
//     "เคย [ปี 2567]" → stored as "เคย ปี 2567" (option, space, typed text)
//   - the "other" choice (`allowOther`, worded by `otherLabel`) → stored as the
//     typed text alone. Only in forms saved before the editor dropped it: it
//     still works there, and otherToOption converts it when the form is edited.
// A chosen text box must be filled in (see hasMissingText).

const DEFAULT_OTHER_LABEL = 'อื่นๆ (ระบุ)';
const CHOICE_TYPES = ['multiple_choice', 'checkboxes', 'dropdown'];
const OTHER = 'other';

export const isChoiceType = (type) => CHOICE_TYPES.includes(type);

// A question's text-box settings, ready to spread into a saved field or back
// into editor state. Dropped when the type isn't a choice.
export const choiceSettings = (q) => {
  if (!isChoiceType(q.type)) return {};
  const textOptions = (q.textOptions || []).filter((i) => i < (q.options || []).length);
  return textOptions.length ? { textOptions } : {};
};

// Saved field with "other" → the same field with it as an ordinary last option
// that has a text box, so the editor shows it like any other option.
export const otherToOption = (field) => {
  if (!field.allowOther || !isChoiceType(field.type)) return field;
  const { allowOther, otherLabel, ...rest } = field;
  const options = field.options || [];
  return {
    ...rest,
    options: [...options, otherLabel?.trim() || DEFAULT_OTHER_LABEL],
    textOptions: [...(field.textOptions || []), options.length],
  };
};

const textLabels = (field) =>
  (field.textOptions || []).map((i) => String(field.options?.[i] ?? '').trim());

const compose = (option, text) => `${option.trim()} ${text}`;

// True when a chosen option's text box was left empty. A blank single-choice
// "other" is just '' — an unanswered question — so it is not reported here.
export const hasMissingText = (field, v) => {
  if (!isChoiceType(field.type)) return false;
  const labels = textLabels(field);
  if (Array.isArray(v)) return v.some((x) => !String(x).trim() || labels.includes(String(x).trim()));
  return !!v && labels.includes(String(v).trim());
};

// Final form of an answer for sending: typed text trimmed, no blank or repeated
// ticks. Fixed options are kept exactly as written so they still match the form.
export const cleanChoice = (v, options = []) => {
  const clean = (x) => ((options || []).includes(x) ? x : String(x).trim());
  if (Array.isArray(v)) return [...new Set(v.map(clean).filter(Boolean))];
  return typeof v === 'string' ? clean(v) : v;
};

// The choices to draw: fixed options, then "other".
const choicesOf = (field) => [
  ...(field.options || []).map((label, i) => ({
    id: i, label, hasText: (field.textOptions || []).includes(i),
  })),
  ...(field.allowOther
    ? [{ id: OTHER, label: field.otherLabel?.trim() || DEFAULT_OTHER_LABEL, hasText: true }]
    : []),
];

const answerOf = (choice, text = '') => {
  if (choice.id === OTHER) return text.trim();
  return choice.hasText ? compose(choice.label, text.trim()) : choice.label;
};

// Stored answer → { id, text }, or null when it matches no choice.
const parseAnswer = (choices, v) => {
  if (v == null || v === '') return null;
  const fixed = choices.find((c) => c.id !== OTHER && !c.hasText && c.label === v);
  if (fixed) return { id: fixed.id, text: '' };
  const withText = choices.find((c) =>
    c.id !== OTHER && c.hasText && `${v} `.startsWith(compose(c.label, '')));
  if (withText) return { id: withText.id, text: String(v).slice(withText.label.trim().length + 1) };
  return choices.some((c) => c.id === OTHER) ? { id: OTHER, text: String(v) } : null;
};

/**
 * field:    { type, options, textOptions, allowOther, otherLabel }
 * inputCls: classes for the select / text box
 * rowCls:   (checked) => classes for one radio / checkbox row
 */
const ChoiceField = ({ field, value, onChange, inputCls, rowCls, emptyLabel = '— เลือก —' }) => {
  const choices = choicesOf(field);
  const multiple = field.type === 'checkboxes';

  const [initial] = useState(() =>
    (Array.isArray(value) ? value : [value]).map((v) => parseAnswer(choices, v)).filter(Boolean));
  const [picked, setPicked] = useState(() => initial.map((a) => a.id));
  // Typed text per choice; kept while unpicked so switching back restores it.
  const [texts, setTexts] = useState(() => Object.fromEntries(initial.map((a) => [a.id, a.text])));

  const update = (nextPicked, nextTexts = texts) => {
    setPicked(nextPicked);
    setTexts(nextTexts);
    // In the form's order, whatever order they were picked in.
    const answers = choices
      .filter((c) => nextPicked.includes(c.id))
      .map((c) => answerOf(c, nextTexts[c.id]));
    onChange(multiple ? answers : answers[0] ?? '');
  };

  const withPicked = (id) => {
    if (!multiple) return [id];
    return picked.includes(id) ? picked : [...picked, id];
  };
  const toggle = (id, on) => update(on ? withPicked(id) : picked.filter((x) => x !== id));

  const textBox = (c) => (
    <input
      type="text"
      value={texts[c.id] || ''}
      // Clicking or typing in the box also picks its choice.
      onClick={() => { if (!picked.includes(c.id)) update(withPicked(c.id)); }}
      onChange={(e) => update(withPicked(c.id), { ...texts, [c.id]: e.target.value })}
      placeholder="โปรดระบุ"
      aria-label={`${c.label} โปรดระบุ`}
      className={`${inputCls} flex-1 min-w-[8rem]`}
    />
  );

  if (field.type === 'dropdown') {
    const current = choices.find((c) => c.id === picked[0]);
    return (
      <div className="flex flex-wrap gap-2">
        <select
          value={current ? String(current.id) : ''}
          onChange={(e) => {
            const c = choices.find((x) => String(x.id) === e.target.value);
            update(c ? [c.id] : []);
          }}
          className={`${inputCls} flex-1 min-w-[8rem]`}
        >
          <option value="">{emptyLabel}</option>
          {choices.map((c) => <option key={c.id} value={String(c.id)}>{c.label}</option>)}
        </select>
        {current?.hasText && textBox(current)}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {choices.map((c) => {
        const checked = picked.includes(c.id);
        // The whole row is the click target, except beside a text box.
        const Row = c.hasText ? 'div' : 'label';
        const Choice = c.hasText ? 'label' : 'span';
        return (
          <Row key={c.id} className={`${rowCls(checked)} flex-wrap`}>
            <Choice className="flex items-center gap-2 cursor-pointer">
              <input
                type={multiple ? 'checkbox' : 'radio'}
                checked={checked}
                onChange={(e) => toggle(c.id, e.target.checked)}
                className="w-4 h-4 shrink-0 accent-yrupink-500"
              />
              <span>{c.label}</span>
            </Choice>
            {c.hasText && textBox(c)}
          </Row>
        );
      })}
    </div>
  );
};

export default ChoiceField;
