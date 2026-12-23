import React, { useState } from 'react';

// Choice inputs shared by the registration form and the assessment survey, with
// an optional "other" choice that reveals a free-text box. The stored value is
// always the final answer (the typed text when "other" is chosen).

export const DEFAULT_OTHER_LABEL = 'อื่นๆ (ระบุ)';
const OTHER_TYPES = ['multiple_choice', 'checkboxes', 'dropdown'];
const OTHER = '__other__';

export const supportsOther = (type) => OTHER_TYPES.includes(type);

// The "other" settings of a question, ready to spread into a saved field or
// back into editor state. Dropped when the type can't have an "other" choice.
export const otherSettings = (q) => {
  if (!q.allowOther || !supportsOther(q.type)) return {};
  const label = (q.otherLabel || '').trim();
  return { allowOther: true, ...(label ? { otherLabel: label } : {}) };
};

// True when "other" is ticked in a checkbox answer but nothing was typed.
export const hasBlankOther = (v) => Array.isArray(v) && v.some((x) => !String(x).trim());

// Final form of an answer for sending: typed text trimmed, no blank or repeated
// ticks. Fixed options are kept exactly as written so they still match the form.
export const cleanChoice = (v, options = []) => {
  const clean = (x) => ((options || []).includes(x) ? x : String(x).trim());
  if (Array.isArray(v)) return [...new Set(v.map(clean).filter(Boolean))];
  return typeof v === 'string' ? clean(v) : v;
};

const OtherInput = ({ value, onChange, label, className }) => (
  <input
    type="text"
    value={value}
    onChange={(e) => onChange(e.target.value)}
    placeholder="โปรดระบุ"
    aria-label={label}
    autoFocus
    className={className}
  />
);

/**
 * field:    { type, options, allowOther, otherLabel }
 * inputCls: classes for the select / text box
 * rowCls:   (checked) => classes for one radio / checkbox row
 */
const ChoiceField = ({ field, ...props }) => {
  const shared = {
    ...props,
    opts: field.options || [],
    allowOther: !!field.allowOther,
    otherLabel: field.otherLabel?.trim() || DEFAULT_OTHER_LABEL,
  };
  if (field.type === 'checkboxes') return <Checkboxes {...shared} />;
  return <SingleChoice {...shared} dropdown={field.type === 'dropdown'} />;
};

// Radio list or dropdown.
const SingleChoice = ({
  dropdown, opts, allowOther, otherLabel, value, onChange, inputCls, rowCls, emptyLabel = '— เลือก —',
}) => {
  // "other" when a value exists that isn't one of the fixed options.
  const [other, setOther] = useState(allowOther && !!value && !opts.includes(value));
  const pick = (v) => { setOther(false); onChange(v); };
  const pickOther = () => { setOther(true); onChange(''); };
  const otherInput = other && (
    <OtherInput value={value ?? ''} onChange={onChange} label={otherLabel} className={inputCls} />
  );

  if (dropdown) {
    return (
      <div className="space-y-2">
        <select
          value={other ? OTHER : (value ?? '')}
          onChange={(e) => (e.target.value === OTHER ? pickOther() : pick(e.target.value))}
          className={inputCls}
        >
          <option value="">{emptyLabel}</option>
          {opts.map((o, i) => <option key={i} value={o}>{o}</option>)}
          {allowOther && <option value={OTHER}>{otherLabel}</option>}
        </select>
        {otherInput}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {opts.map((o, i) => (
        <Row key={i} type="radio" label={o} checked={!other && value === o} onChange={() => pick(o)} rowCls={rowCls} />
      ))}
      {allowOther && (
        <Row type="radio" label={otherLabel} checked={other} onChange={pickOther} rowCls={rowCls} />
      )}
      {otherInput}
    </div>
  );
};

// Any number of answers. The value is an array of the ticked options plus the
// typed "other" text ('' while ticked but not filled in — see hasBlankOther).
const Checkboxes = ({ opts, allowOther, otherLabel, value, onChange, inputCls, rowCls }) => {
  const initial = Array.isArray(value) ? value : [];
  const [picked, setPicked] = useState(() => initial.filter((v) => opts.includes(v)));
  const [other, setOther] = useState(() =>
    (allowOther ? initial.find((v) => !opts.includes(v)) ?? null : null)); // null = not ticked

  const update = (nextPicked, nextOther) => {
    setPicked(nextPicked);
    setOther(nextOther);
    onChange([
      ...opts.filter((o) => nextPicked.includes(o)), // keep the form's option order
      ...(nextOther === null ? [] : [nextOther]),
    ]);
  };

  return (
    <div className="space-y-2">
      {opts.map((o, i) => (
        <Row
          key={i}
          type="checkbox"
          label={o}
          checked={picked.includes(o)}
          onChange={(on) => update(on ? [...picked, o] : picked.filter((x) => x !== o), other)}
          rowCls={rowCls}
        />
      ))}
      {allowOther && (
        <Row
          type="checkbox"
          label={otherLabel}
          checked={other !== null}
          onChange={(on) => update(picked, on ? '' : null)}
          rowCls={rowCls}
        />
      )}
      {other !== null && (
        <OtherInput value={other} onChange={(v) => update(picked, v)} label={otherLabel} className={inputCls} />
      )}
    </div>
  );
};

const Row = ({ type, label, checked, onChange, rowCls }) => (
  <label className={rowCls(checked)}>
    <input
      type={type}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="w-4 h-4 shrink-0 accent-yrupink-500"
    />
    <span>{label}</span>
  </label>
);

export default ChoiceField;
