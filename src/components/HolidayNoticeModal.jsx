import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import axios from 'axios';
import { FiX, FiSend, FiAlertTriangle, FiCheckCircle, FiUsers } from 'react-icons/fi';
import { apiUrl } from '@/config/api';
import BrandSelect from './BrandSelect';
import { getSectionDisplayLabel } from '../utils/employeeAssignments';
import {
  DEFAULT_HOLIDAY_FORM,
  HOLIDAY_AUDIENCE_OPTIONS,
  HOLIDAY_REASON_MAX,
  addDaysISO,
  buildHolidayPayload,
  buildHolidaySmsPreview,
  isHolidayAudienceReady,
  nextWorkingDayISO,
  todayISO,
  validateHolidayForm,
} from '../utils/holidayNotice';

const MOBILE_BREAKPOINT = '768px';
const PREVIEW_DEBOUNCE_MS = 450;
// Resolved per request: the active school's API host is set asynchronously by SchoolProvider.
const holidayUrl = () => apiUrl('/masters/messages/holiday/');

const spin = keyframes`to { transform: rotate(360deg); }`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1200;
  padding: 2vh 2vw;
  box-sizing: border-box;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    padding: 0;
    align-items: flex-end;
  }
`;

const Card = styled.div`
  width: min(92vw, 1000px);
  max-height: 92vh;
  background: #fff;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.15);

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    width: 100%;
    border-radius: 16px 16px 0 0;
  }
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 22px;
  border-bottom: 1px solid #ececec;
`;

const Title = styled.div`
  font-family: "Comfortaa", sans-serif;
  font-size: 18px;
  color: #333;
`;

const IconButton = styled.button`
  border: none;
  background: transparent;
  cursor: pointer;
  color: #555;
  display: flex;
  padding: 4px;
`;

const Body = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 22px;
  padding: 18px 22px;
  overflow-y: auto;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    grid-template-columns: 1fr;
    padding: 16px;
  }
`;

const Column = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
`;

const Group = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const Row = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`;

const Label = styled.label`
  font-family: "Roboto", sans-serif;
  font-size: 13px;
  color: #626060;
  display: flex;
  justify-content: space-between;
`;

const Input = styled.input`
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid ${(p) => (p.$error ? '#ff4444' : '#ccc')};
  font-family: "Roboto", sans-serif;
  font-size: 14px;
  min-height: 42px;
  box-sizing: border-box;
  width: 100%;

  &:focus {
    outline: none;
    border-color: var(--color-primary);
  }
`;

const CheckRow = styled.label`
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: "Roboto", sans-serif;
  font-size: 14px;
  color: #333;
  cursor: pointer;

  input {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--color-primary);
  }
`;

const Hint = styled.div`
  font-family: "Roboto", sans-serif;
  font-size: 12px;
  color: #8a8a8a;
`;

const FieldError = styled.div`
  font-family: "Roboto", sans-serif;
  font-size: 12px;
  color: #d93025;
`;

const Panel = styled.div`
  border: 1px solid #ececec;
  border-radius: 12px;
  padding: 14px;
  background: #fafafa;
`;

const PanelTitle = styled.div`
  font-family: "Roboto", sans-serif;
  font-size: 13px;
  font-weight: 500;
  color: #333;
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
`;

const SmsBubble = styled.div`
  background: #fff;
  border: 1px solid #e3e3e3;
  border-radius: 12px 12px 12px 2px;
  padding: 12px 14px;
  font-family: "Roboto", sans-serif;
  font-size: 14px;
  line-height: 1.45;
  color: #222;
  white-space: pre-wrap;
  word-break: break-word;
`;

const Stats = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
`;

const Stat = styled.div`
  background: #fff;
  border: 1px solid #ececec;
  border-radius: 10px;
  padding: 10px;
  text-align: center;
  font-family: "Roboto", sans-serif;

  strong {
    display: block;
    font-size: 20px;
    color: ${(p) => p.$color || '#222'};
  }

  span {
    font-size: 12px;
    color: #777;
  }
`;

const List = styled.ul`
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  max-height: 170px;
  overflow-y: auto;
  font-family: "Roboto", sans-serif;
  font-size: 13px;

  li {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 2px;
    border-bottom: 1px solid #f0f0f0;
  }

  li small {
    color: #999;
    text-align: right;
  }
`;

const Footer = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 22px;
  border-top: 1px solid #ececec;
  flex-wrap: wrap;
`;

const ConfirmText = styled.div`
  flex: 1;
  min-width: 200px;
  font-family: "Roboto", sans-serif;
  font-size: 14px;
  color: #8a5a00;
  display: flex;
  align-items: center;
  gap: 8px;
`;

const Button = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border-radius: 24px;
  font-family: "Roboto", sans-serif;
  font-size: 14px;
  cursor: pointer;
  border: 1px solid ${(p) => (p.$primary ? 'transparent' : '#ccc')};
  background: ${(p) => (p.$primary ? 'var(--color-primary)' : '#fff')};
  color: #222;

  &:disabled {
    background: ${(p) => (p.$primary ? '#cccccc' : '#f4f4f4')};
    cursor: not-allowed;
  }
`;

const Spinner = styled.span`
  width: 14px;
  height: 14px;
  border: 2px solid rgba(0, 0, 0, 0.2);
  border-top-color: #333;
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
`;

const ResultBanner = styled.div`
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px;
  border-radius: 12px;
  font-family: "Roboto", sans-serif;
  font-size: 15px;
  background: ${(p) => (p.$warn ? '#fff6e5' : '#eaf7ee')};
  color: ${(p) => (p.$warn ? '#8a5a00' : '#1e7b3c')};
`;

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`,
  'Content-Type': 'application/json',
});

const apiErrorMessage = (error, fallback) => {
  const data = error?.response?.data;
  if (typeof data?.message === 'string' && !data?.errors) return data.message;
  if (data?.errors && typeof data.errors === 'object') {
    const first = Object.values(data.errors).flat()[0];
    if (typeof first === 'string') return first;
  }
  return data?.detail || fallback;
};

const HolidayNoticeModal = ({ open, onClose, onSent, classes, batches, sectionsByClass, isLookupLoading }) => {
  const [form, setForm] = useState(DEFAULT_HOLIDAY_FORM);
  const [errors, setErrors] = useState({});
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [result, setResult] = useState(null);
  const previewRequestRef = useRef(null);

  const classSections = useMemo(
    () => sectionsByClass[form.class_name] || [],
    [sectionsByClass, form.class_name]
  );
  const lastHolidayDate = form.is_multi_day ? form.holiday_end_date : form.holiday_date;
  const smsPreview = buildHolidaySmsPreview({
    wardName: '',
    holidayDate: form.holiday_date,
    holidayEndDate: lastHolidayDate,
    reason: form.reason,
    resumeDate: form.resume_date,
  });

  useEffect(() => {
    if (!open) return;
    setForm(DEFAULT_HOLIDAY_FORM);
    setErrors({});
    setPreview(null);
    setPreviewError('');
    setIsConfirming(false);
    setResult(null);
  }, [open]);

  // Suggest the next working day for resume until the user picks one themselves
  useEffect(() => {
    if (form.resume_date_touched || !lastHolidayDate) return;
    const suggested = nextWorkingDayISO(lastHolidayDate);
    if (suggested !== form.resume_date) {
      setForm((prev) => ({ ...prev, resume_date: suggested }));
    }
  }, [lastHolidayDate, form.resume_date_touched, form.resume_date]);

  // Live recipient preview (server dry run), debounced; stale responses are aborted
  useEffect(() => {
    if (!open || result) return undefined;
    setIsConfirming(false);
    if (!isHolidayAudienceReady(form)) {
      setPreview(null);
      setPreviewError('');
      setIsPreviewLoading(false);
      return undefined;
    }
    setIsPreviewLoading(true); // block Send while the count is being refreshed
    const timer = setTimeout(async () => {
      previewRequestRef.current?.abort();
      const controller = new AbortController();
      previewRequestRef.current = controller;
      setIsPreviewLoading(true);
      try {
        const response = await axios.post(holidayUrl(), buildHolidayPayload(form, { dryRun: true }), {
          headers: authHeaders(),
          signal: controller.signal,
        });
        setPreview(response.data?.data || null);
        setPreviewError('');
      } catch (error) {
        if (axios.isCancel(error)) return;
        setPreview(null);
        setPreviewError(apiErrorMessage(error, 'Could not load recipients'));
      } finally {
        if (previewRequestRef.current === controller) setIsPreviewLoading(false);
      }
    }, PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // Keyed on the fields that change the audience; reason affects the "already notified" count
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    result,
    form.target_audience,
    form.classes,
    form.batch,
    form.class_name,
    form.section,
    form.holiday_date,
    form.holiday_end_date,
    form.is_multi_day,
    form.resume_date,
    form.reason,
  ]);

  useEffect(() => () => previewRequestRef.current?.abort(), []);

  if (!open) return null;

  const update = (name, value) => {
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'target_audience') {
        Object.assign(next, { classes: [], batch: '', class_name: '', section: '' });
      }
      if (name === 'class_name') next.section = '';
      if (name === 'resume_date') next.resume_date_touched = true;
      if (name === 'is_multi_day' && !value) next.holiday_end_date = '';
      return next;
    });
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  };
  const onField = (e) => update(e.target.name, e.target.value);

  const handleSendClick = () => {
    const nextErrors = validateHolidayForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    if (!preview?.totals?.to_send) {
      setErrors({ general: 'No parents to notify for this selection.' });
      return;
    }
    setIsConfirming(true);
  };

  const handleConfirmSend = async () => {
    setIsSending(true);
    try {
      const response = await axios.post(holidayUrl(), buildHolidayPayload(form), {
        headers: authHeaders(),
      });
      setResult(response.data?.data || null);
      onSent?.(response.data?.message || 'Holiday notice sent');
    } catch (error) {
      setErrors({ general: apiErrorMessage(error, 'Failed to send holiday notice. Please try again.') });
    } finally {
      setIsSending(false);
      setIsConfirming(false);
    }
  };

  const handleClose = () => {
    if (!isSending) onClose();
  };

  const renderResult = () => {
    const { totals, failed = [], skipped = [] } = result;
    return (
      <Body>
        <ResultBanner $warn={totals.failed > 0}>
          {totals.failed > 0 ? <FiAlertTriangle /> : <FiCheckCircle />}
          Sent to {totals.sent} parent(s)
          {totals.failed > 0 && `, ${totals.failed} failed`}
          {totals.skipped > 0 && `, ${totals.skipped} skipped`}.
        </ResultBanner>
        {failed.length > 0 && (
          <Panel>
            <PanelTitle>Failed ({failed.length})</PanelTitle>
            <List>
              {failed.map((item) => (
                <li key={item.id}>
                  <span>{item.name} · {item.class || '-'} {item.section || ''}</span>
                  <small>{item.error}</small>
                </li>
              ))}
            </List>
          </Panel>
        )}
        {skipped.length > 0 && (
          <Panel>
            <PanelTitle>Skipped ({skipped.length})</PanelTitle>
            <List>
              {skipped.map((item) => (
                <li key={item.id}>
                  <span>{item.name} · {item.class || '-'} {item.section || ''}</span>
                  <small>{item.reason}</small>
                </li>
              ))}
            </List>
          </Panel>
        )}
      </Body>
    );
  };

  const totals = preview?.totals;

  return (
    <Overlay onClick={handleClose}>
      <Card role="dialog" aria-modal="true" aria-labelledby="holiday-notice-title" onClick={(e) => e.stopPropagation()}>
        <Header>
          <Title id="holiday-notice-title">Send Holiday Notice</Title>
          <IconButton type="button" onClick={handleClose} aria-label="Close" disabled={isSending}>
            <FiX size={20} />
          </IconButton>
        </Header>

        {result ? renderResult() : (
          <Body>
            <Column>
              <Group>
                <Label htmlFor="holiday-audience">Target Audience</Label>
                <BrandSelect
                  variant="field"
                  name="target_audience"
                  aria-label="Target Audience"
                  value={form.target_audience}
                  onChange={onField}
                  disabled={isSending}
                  options={HOLIDAY_AUDIENCE_OPTIONS}
                />
              </Group>

              {form.target_audience === 'CLASS' && (
                <>
                  <Group>
                    <Label>Classes</Label>
                    <BrandSelect
                      variant="field"
                      name="classes"
                      multiple
                      aria-label="Classes"
                      placeholder="Select Classes"
                      value={form.classes}
                      onChange={onField}
                      disabled={isSending || isLookupLoading}
                      error={Boolean(errors.classes)}
                      options={classes.map((cls) => ({ value: String(cls.id), label: cls.name }))}
                    />
                    {errors.classes && <FieldError>{errors.classes}</FieldError>}
                  </Group>
                  <Group>
                    <Label>Batch (optional)</Label>
                    <BrandSelect
                      variant="field"
                      name="batch"
                      aria-label="Batch"
                      value={String(form.batch || '')}
                      onChange={onField}
                      disabled={isSending || isLookupLoading}
                      options={[
                        { value: '', label: 'All batches' },
                        ...batches.map((b) => ({ value: String(b.id), label: b.name })),
                      ]}
                    />
                  </Group>
                </>
              )}

              {form.target_audience === 'SECTION' && (
                <Row>
                  <Group>
                    <Label>Class</Label>
                    <BrandSelect
                      variant="field"
                      name="class_name"
                      aria-label="Class"
                      value={String(form.class_name || '')}
                      onChange={onField}
                      disabled={isSending || isLookupLoading}
                      error={Boolean(errors.class_name)}
                      options={[
                        { value: '', label: 'Select Class' },
                        ...classes.map((cls) => ({ value: String(cls.id), label: cls.name })),
                      ]}
                    />
                    {errors.class_name && <FieldError>{errors.class_name}</FieldError>}
                  </Group>
                  <Group>
                    <Label>Section</Label>
                    <BrandSelect
                      variant="field"
                      name="section"
                      aria-label="Section"
                      value={String(form.section || '')}
                      onChange={onField}
                      disabled={isSending || isLookupLoading || !form.class_name}
                      error={Boolean(errors.section)}
                      options={[
                        { value: '', label: form.class_name ? 'Select Section' : 'Select a class first' },
                        ...classSections.map((s) => ({
                          value: String(s.id),
                          label: getSectionDisplayLabel(s, classSections),
                        })),
                      ]}
                    />
                    {errors.section && <FieldError>{errors.section}</FieldError>}
                  </Group>
                </Row>
              )}

              {form.target_audience === 'BATCH' && (
                <Group>
                  <Label>Batch</Label>
                  <BrandSelect
                    variant="field"
                    name="batch"
                    aria-label="Batch"
                    value={String(form.batch || '')}
                    onChange={onField}
                    disabled={isSending || isLookupLoading}
                    error={Boolean(errors.batch)}
                    options={[
                      { value: '', label: 'Select Batch' },
                      ...batches.map((b) => ({ value: String(b.id), label: b.name })),
                    ]}
                  />
                  {errors.batch && <FieldError>{errors.batch}</FieldError>}
                </Group>
              )}

              <CheckRow>
                <input
                  type="checkbox"
                  checked={form.is_multi_day}
                  onChange={(e) => update('is_multi_day', e.target.checked)}
                  disabled={isSending}
                />
                Holiday is more than one day
              </CheckRow>

              <Row>
                <Group>
                  <Label htmlFor="holiday-date">{form.is_multi_day ? 'From' : 'Holiday Date'}</Label>
                  <Input
                    id="holiday-date"
                    type="date"
                    name="holiday_date"
                    min={todayISO()}
                    value={form.holiday_date}
                    onChange={onField}
                    disabled={isSending}
                    $error={Boolean(errors.holiday_date)}
                  />
                  {errors.holiday_date && <FieldError>{errors.holiday_date}</FieldError>}
                </Group>
                {form.is_multi_day ? (
                  <Group>
                    <Label htmlFor="holiday-end-date">To</Label>
                    <Input
                      id="holiday-end-date"
                      type="date"
                      name="holiday_end_date"
                      min={form.holiday_date || todayISO()}
                      value={form.holiday_end_date}
                      onChange={onField}
                      disabled={isSending}
                      $error={Boolean(errors.holiday_end_date)}
                    />
                    {errors.holiday_end_date && <FieldError>{errors.holiday_end_date}</FieldError>}
                  </Group>
                ) : (
                  <ResumeField form={form} errors={errors} onField={onField} disabled={isSending} min={lastHolidayDate} />
                )}
              </Row>

              {form.is_multi_day && (
                <ResumeField form={form} errors={errors} onField={onField} disabled={isSending} min={lastHolidayDate} />
              )}

              <Group>
                <Label htmlFor="holiday-reason">
                  <span>Reason</span>
                  <span>{form.reason.length}/{HOLIDAY_REASON_MAX}</span>
                </Label>
                <Input
                  id="holiday-reason"
                  name="reason"
                  value={form.reason}
                  onChange={onField}
                  maxLength={HOLIDAY_REASON_MAX}
                  placeholder="e.g. Gandhi Jayanti"
                  disabled={isSending}
                  $error={Boolean(errors.reason)}
                />
                {errors.reason ? <FieldError>{errors.reason}</FieldError> : (
                  <Hint>English only — keeps it a single SMS and matches the approved template.</Hint>
                )}
              </Group>
            </Column>

            <Column>
              <Panel>
                <PanelTitle>SMS preview</PanelTitle>
                <SmsBubble>{smsPreview}</SmsBubble>
                <Hint style={{ marginTop: 8 }}>Each parent sees their own ward&apos;s name.</Hint>
              </Panel>

              <Panel>
                <PanelTitle>
                  <FiUsers /> Recipients {isPreviewLoading && <Spinner />}
                </PanelTitle>
                {!isHolidayAudienceReady(form) && (
                  <Hint>Choose the audience and holiday date to see who will receive this.</Hint>
                )}
                {previewError && <FieldError>{previewError}</FieldError>}
                {totals && (
                  <>
                    <Stats>
                      <Stat $color="#1e7b3c"><strong>{totals.to_send}</strong><span>Will receive</span></Stat>
                      <Stat $color={totals.skipped ? '#b26a00' : undefined}><strong>{totals.skipped}</strong><span>Skipped</span></Stat>
                      <Stat><strong>{totals.estimated_credits}</strong><span>SMS credits</span></Stat>
                    </Stats>
                    {preview.by_class?.length > 0 && (
                      <List>
                        {preview.by_class.map((row) => (
                          <li key={`${row.class}-${row.section}`}>
                            <span>{row.class} {row.section !== '-' ? `· ${row.section}` : ''}</span>
                            <small>{row.count}</small>
                          </li>
                        ))}
                      </List>
                    )}
                    {preview.skipped?.length > 0 && (
                      <details style={{ marginTop: 10, fontFamily: 'Roboto, sans-serif', fontSize: 13 }}>
                        <summary style={{ cursor: 'pointer', color: '#b26a00' }}>
                          View {preview.skipped.length} skipped student(s)
                        </summary>
                        <List>
                          {preview.skipped.map((item) => (
                            <li key={item.id}>
                              <span>{item.name} · {item.class || '-'} {item.section || ''}</span>
                              <small>{item.reason}</small>
                            </li>
                          ))}
                        </List>
                      </details>
                    )}
                  </>
                )}
              </Panel>
            </Column>
          </Body>
        )}

        <Footer>
          {result ? (
            <Button type="button" $primary onClick={onClose}>Done</Button>
          ) : (
            <>
              {errors.general && <ConfirmText style={{ color: '#d93025' }}>{errors.general}</ConfirmText>}
              {isConfirming && !errors.general && (
                <ConfirmText>
                  <FiAlertTriangle />
                  Send to {totals?.to_send} parent(s)? SMS cannot be recalled.
                </ConfirmText>
              )}
              <Button
                type="button"
                onClick={isConfirming ? () => setIsConfirming(false) : handleClose}
                disabled={isSending}
              >
                {isConfirming ? 'Back' : 'Cancel'}
              </Button>
              <Button
                type="button"
                $primary
                onClick={isConfirming ? handleConfirmSend : handleSendClick}
                disabled={isSending || isPreviewLoading || !totals?.to_send}
              >
                {isSending ? <Spinner /> : <FiSend />}
                {isSending
                  ? 'Sending...'
                  : isConfirming
                    ? 'Confirm & Send'
                    : `Send to ${totals?.to_send ?? 0} parent(s)`}
              </Button>
            </>
          )}
        </Footer>
      </Card>
    </Overlay>
  );
};

const ResumeField = ({ form, errors, onField, disabled, min }) => (
  <Group>
    <Label htmlFor="holiday-resume-date">Classes Resume On</Label>
    <Input
      id="holiday-resume-date"
      type="date"
      name="resume_date"
      min={min ? addDaysISO(min, 1) : undefined}
      value={form.resume_date}
      onChange={onField}
      disabled={disabled}
      $error={Boolean(errors.resume_date)}
    />
    {errors.resume_date ? <FieldError>{errors.resume_date}</FieldError> : (
      !form.resume_date_touched && form.resume_date && <Hint>Next working day (Sundays skipped)</Hint>
    )}
  </Group>
);

export default HolidayNoticeModal;
