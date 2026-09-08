import { API_BASE_URL } from '@/config/api';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import axios from 'axios';
import Add from '../../assets/add.svg';
import { useAcademicYear } from '../../context/AcademicYearContext';
import { useSchool } from '../../context/SchoolContext';
import { normalizeApiList } from '../../utils/employeeAssignments';
import {
  createBatch,
  deduplicateBatches,
  ensureMasterByName,
  fetchBatches,
  fetchGroups,
  getGroupBatchCatalog,
  normalizeBatchOptionName,
} from '../../utils/groupBatchMasters';
import { apiDateToInputValue, isValidInputDate } from '../../utils/dateUtils';
import {
  fetchStudentById,
  formatStudentApiError,
  mapStudentDetailToForm,
  prepareStudentRequest,
} from '../../utils/studentApi';
import BrandSelect from '../../components/BrandSelect';

const MOBILE_BREAKPOINT = '768px';
const SMALL_MOBILE = '480px';

/** Spoorthi student stream options — merged with API masters when present. */
const SPOORTHI_BATCH_PRESETS = ['IIT', 'State'];

const DialogOverlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.5);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    align-items: flex-start;
  }
`;

const DialogContainer = styled.div`
  position: absolute;
  right: 0;
  background-color: var(--color-panel, #FFE6BB);
  width: 35%;
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    height: 100vh;
    height: 100dvh;
  }
`;

const DialogHeader = styled.div`
  margin-left: 2vw;
  margin-top: 5vh;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    margin-left: 1rem;
    margin-top: max(1rem, env(safe-area-inset-top));
    padding-right: 1rem;
  }

  @media (max-width: ${SMALL_MOBILE}) {
    margin-left: 0.75rem;
    margin-top: max(0.75rem, env(safe-area-inset-top));
    padding-right: 0.75rem;
  }
`;

const DialogContent = styled.div`
  flex: 1;
  padding-left: 2vw;
  margin-top: 4vh;
  padding-right: 2vw;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    padding-left: 1rem;
    padding-right: 1rem;
    margin-top: 1rem;
    padding-bottom: max(1rem, env(safe-area-inset-bottom));
  }

  @media (max-width: ${SMALL_MOBILE}) {
    padding-left: 0.75rem;
    padding-right: 0.75rem;
    margin-top: 0.75rem;
  }
`;

const spin = keyframes`
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
`;

const LoadingContainer = styled.div`
  display: flex;
  flex-direction: column;
  margin-top: auto;
  margin-bottom: auto;
  align-items: center;
  justify-content: center;
  gap: 20px;
`;

const Spinner = styled.div`
  width: 50px;
  height: 50px;
  border: 5px solid rgba(255, 185, 66, 0.2);
  border-radius: 50%;
  border-top-color: var(--color-primary);
  animation: ${spin} 1s ease-in-out infinite;
`;

const CircleIconContainer = styled.div`
  width: 5.7vh;
  height: 5.7vh;
  border-radius: 50%;
  background:  #FEA592;
  display: flex;
  cursor: pointer;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  flex-shrink: 0;

  &:hover {
    background-color: #FF7E62;
    transform: scale(1.05);
  }

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
  }

  @media (max-width: ${SMALL_MOBILE}) {
    width: 40px;
    height: 40px;
    min-width: 40px;
    min-height: 40px;
  }
`;

const CloseIcon = styled.img`
  height: 1.8vh;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    height: 18px;
  }
`;

const ImageUploadContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 2.4vh;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    margin-bottom: 1.25rem;
  }
`;

const ImagePreview = styled.img`
  width: 13vh;
  height: 13vh;
  border-radius: 2vh;
  background-color: #fff;
  margin-bottom: 10px;
  object-fit: cover;
  cursor: pointer;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    width: 100px;
    height: 100px;
    border-radius: 1rem;
  }

  @media (max-width: ${SMALL_MOBILE}) {
    width: 88px;
    height: 88px;
  }
`;

const ErrorAlert = styled.div`
  color: red;
  margin-bottom: 15px;
  padding: 10px;
  background-color: rgba(255, 0, 0, 0.1);
  border-radius: 4px;
  white-space: pre-line;
  font-family: "Roboto", sans-serif;

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    font-size: 0.875rem;
    padding: 0.75rem;
    margin-bottom: 1rem;
    border-radius: 0.5rem;
  }
`;

const StudentForm = styled.form`
  input:not([type="checkbox"]):not([type="file"]),
  select,
  button[type="submit"] {
    box-sizing: border-box;
  }

  select {
    accent-color: var(--color-primary);
    width: 100%;
    cursor: pointer;

    &:focus {
      border-color: var(--color-primary) !important;
      outline: none;
      box-shadow: 0 0 0 2px var(--color-primary-soft);
    }
  }

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    input:not([type="checkbox"]):not([type="file"]),
    select {
      padding: 0.75rem 1rem !important;
      font-size: 16px !important;
      border-radius: 0.5rem !important;
      min-height: 44px !important;
    }

    input[type="file"] {
      padding: 0.65rem 0.75rem !important;
      font-size: 14px !important;
      border-radius: 0.5rem !important;
      min-height: 44px !important;
    }

    button[type="submit"] {
      padding: 0.85rem 1rem !important;
      font-size: 1rem !important;
      font-weight: 500;
      border-radius: 0.5rem !important;
      min-height: 48px !important;
      margin-bottom: max(1.5rem, env(safe-area-inset-bottom)) !important;
    }

    label {
      font-size: 0.85rem !important;
    }

    & > div {
      margin-bottom: 1rem !important;
    }

    [data-phone-row="true"] {
      flex-direction: column !important;
      gap: 0.75rem !important;
    }

    [data-flex-row="true"] {
      flex-direction: column !important;
      gap: 0.75rem !important;
      margin-bottom: 1.25rem !important;
    }

    [data-checkbox-row="true"] {
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 0.75rem !important;
      margin-bottom: 1.25rem !important;
    }

    [data-checkbox-row="true"] label {
      min-height: 44px;
      font-size: 0.9rem !important;
    }

    [data-photo-box="true"] {
      width: 100px !important;
      height: 100px !important;
      border-radius: 1rem !important;
    }

    [data-photo-hint="true"] {
      font-size: 0.8rem !important;
    }
  }

  @media (max-width: ${SMALL_MOBILE}) {
    input:not([type="checkbox"]):not([type="file"]),
    select {
      padding: 0.65rem 0.85rem !important;
      font-size: 15px !important;
      min-height: 42px !important;
    }

    button[type="submit"] {
      font-size: 0.95rem !important;
      min-height: 46px !important;
    }

    [data-photo-box="true"] {
      width: 88px !important;
      height: 88px !important;
    }
  }
`;

const Checkbox = styled.input.attrs({ type: 'checkbox' })`
  width: 1.2vw;
  height: 1.2vw;
  margin-left: 0.4vw;
  cursor: pointer;
  border-radius: 8px;
  background-color: white;
  border: 0px solid #e0e0e0;
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  transition: all 0.2s;
  font-family: "Roboto", sans-serif;
  font-size: 0.8vw;
  letter-spacing: 0.7px;
  flex-shrink: 0;
  
  &:checked {
    background-color: var(--color-primary);
    border-color: var(--color-primary);
    
    &::after {
      content: "✓";
      position: absolute;
      color: black;
      font-size: 0.8vw;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
    }
  }
  
  &:hover {
    border-color: var(--color-primary);
  }

  @media (max-width: ${MOBILE_BREAKPOINT}) {
    width: 22px;
    height: 22px;
    min-width: 22px;
    min-height: 22px;
    margin-left: 0;

    &:checked::after {
      font-size: 14px;
    }
  }
`;

const AddStudentDialog = ({ onClose, onSuccess, isEditMode = false, initialData = {} }) => {
  const { academicYears, selectedAcademicYear } = useAcademicYear();
  const { slug: schoolSlug } = useSchool();
  const isSpoorthi = schoolSlug === 'spoorthi';

  const STATUS_CHOICES = [
    { value: 'reservation', label: 'Reservation' },
    { value: 'admission', label: 'Admission' },
  ];

  const normalizeOptionValue = (value) => (value || '').toString().replace(/\s+/g, ' ').trim();

  const TERM_OPTIONS = Array.from({ length: 8 }, (_, i) => i + 1); // Creates [1, 2, ..., 8]

  const [formData, setFormData] = useState({
    name: '',
    father_name: '',
    phone_numbers: ['', ''],
    class_name_id: '',
    section_id: '',
    group: '',
    batch: '',
    admission_no: '',
    pen_no: '',
    status: 'admission',
    date_of_admission: new Date().toISOString().split('T')[0],
    no_of_turns: 4,
    committed_fees: '',
    initial_fee_paid: '',
    is_bookes_given: false,
    is_uniform_given: false,
    is_bag_given: false,
    photo: null,
    dob: '',
    student_aadhar: '',
    father_aadhar: '',
    mother_aadhar: '',
    application_form: null,
    caste_id: '',
    sub_caste_id: '',
    educational_officer_id: '',
    permanent_address: '',
    correcspondent_address: '',
    previous_school: '',
    academic_year_id: selectedAcademicYear?.id || ''
  });

  const [loading, setLoading] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(
    Boolean(isEditMode && initialData?.id)
  );
  const [detailsError, setDetailsError] = useState(null);
  const [studentDetail, setStudentDetail] = useState(null);
  const [error, setError] = useState(null);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [allClassSections, setAllClassSections] = useState([]);
  const [castes, setCastes] = useState([]);
  const [subCastes, setSubCastes] = useState([]);
  const [educationalOfficers, setEducationalOfficers] = useState([]);
  const [fetchingClasses, setFetchingClasses] = useState(false);
  const [fetchingSections, setFetchingSections] = useState(false);
  const [fetchingCastes, setFetchingCastes] = useState(false);
  const [fetchingSubCastes, setFetchingSubCastes] = useState(false);
  const [fetchingEducationalOfficers, setFetchingEducationalOfficers] = useState(false);
  const [masterGroups, setMasterGroups] = useState([]);
  const [masterBatches, setMasterBatches] = useState([]);
  const [fetchingMasters, setFetchingMasters] = useState(false);
  const [imagePreview, setImagePreview] = useState(null);
  const [applicationFormPreview, setApplicationFormPreview] = useState(null);
  const sectionSyncedForDetailRef = useRef(null);
  const sectionGrouping = useMemo(() => {
    const groups = new Set();
    const batches = new Set();

    allClassSections.forEach((section) => {
      const group = normalizeOptionValue(section.group);
      const batch = normalizeOptionValue(section.batch);
      if (group) groups.add(group);
      if (batch) batches.add(batch);
    });

    return {
      hasGroups: groups.size > 0,
      hasBatches: batches.size > 0,
    };
  }, [allClassSections]);

  const groupBatchCatalog = useMemo(
    () =>
      getGroupBatchCatalog({
        masterGroups,
        masterBatches,
        sections: allClassSections,
        students: [],
        classId: formData.class_name_id,
        selectedGroup: formData.group,
        selectedBatch: formData.batch,
      }),
    [
      masterGroups,
      masterBatches,
      allClassSections,
      formData.class_name_id,
      formData.group,
      formData.batch,
    ]
  );

  const availableGroups = useMemo(() => {
    const names = new Set(groupBatchCatalog.groups);
    const current = normalizeOptionValue(formData.group);
    if (current) names.add(current);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [groupBatchCatalog.groups, formData.group]);

  const batchOptions = useMemo(() => {
    const rawList = [...groupBatchCatalog.batches];
    if (isSpoorthi) {
      rawList.push(...SPOORTHI_BATCH_PRESETS);
    }
    const current = normalizeOptionValue(formData.batch);
    if (current) {
      rawList.push(current);
    }
    return deduplicateBatches(rawList).sort((a, b) => a.localeCompare(b));
  }, [groupBatchCatalog.batches, isSpoorthi, formData.batch]);

  const showStudentBatchField =
    Boolean(formData.class_name_id) &&
    (isSpoorthi ||
      groupBatchCatalog.hasPresetBatches ||
      sectionGrouping.hasBatches);

  const batchRequired = isSpoorthi;

  const showGroupField =
    Boolean(formData.class_name_id) &&
    (sectionGrouping.hasGroups || groupBatchCatalog.hasPresetGroups);

  const shouldShowSectionContext =
    (sectionGrouping.hasGroups && !formData.group) ||
    (showStudentBatchField && batchRequired && !formData.batch);
  const editStudentId = studentDetail?.id || initialData?.id;

  const applyStudentToForm = (student) => {
    const mapped = mapStudentDetailToForm(student, {
      fallbackAcademicYearId: selectedAcademicYear?.id || '',
    });
    setFormData({
      ...mapped,
      batch: normalizeBatchOptionName(mapped.batch),
    });
    setImagePreview(typeof student?.photo === 'string' ? student.photo : null);
    setApplicationFormPreview(
      typeof student?.application_form === 'string' ? student.application_form : null
    );
  };

  // Edit: always re-fetch full student details (search rows are lean / may be stale)
  useEffect(() => {
    if (!isEditMode || !initialData?.id) return undefined;

    let cancelled = false;

    const loadDetails = async () => {
      setLoadingDetails(true);
      setDetailsError(null);
      sectionSyncedForDetailRef.current = null;
      try {
        const detail = await fetchStudentById(initialData.id);
        if (cancelled) return;
        setStudentDetail(detail);
        applyStudentToForm(detail);
      } catch (err) {
        console.error('Failed to fetch student details for edit:', err);
        if (cancelled) return;
        setDetailsError(
          formatStudentApiError(err, 'Failed to load latest student details. Showing list data.')
        );
        // Fallback to lean list row so admin can still edit
        setStudentDetail(initialData);
        applyStudentToForm(initialData);
      } finally {
        if (!cancelled) setLoadingDetails(false);
      }
    };

    loadDetails();
    return () => {
      cancelled = true;
    };
    // Only re-fetch when the student id changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, initialData?.id]);

  // After sections load for the student's class, re-sync section + group + batch once
  useEffect(() => {
    if (!isEditMode || !studentDetail?.id || fetchingSections) return;
    if (!formData.class_name_id || !allClassSections.length) return;
    if (sectionSyncedForDetailRef.current === studentDetail.id) return;

    const sectionId =
      studentDetail.section?.id || studentDetail.section_id || formData.section_id;
    if (!sectionId) {
      sectionSyncedForDetailRef.current = studentDetail.id;
      return;
    }

    const matched = allClassSections.find((section) => section.id === sectionId);
    if (!matched) {
      // Sections loaded but this id isn't present — don't keep retrying forever
      sectionSyncedForDetailRef.current = studentDetail.id;
      return;
    }

    const nextGroup = normalizeOptionValue(matched.group);
    const nextBatch = normalizeBatchOptionName(matched.batch);

    setFormData((prev) => ({
      ...prev,
      section_id: matched.id,
      group: nextGroup || prev.group,
      batch: nextBatch || normalizeBatchOptionName(prev.batch),
    }));
    sectionSyncedForDetailRef.current = studentDetail.id;
  }, [
    isEditMode,
    studentDetail,
    allClassSections,
    fetchingSections,
    formData.class_name_id,
    formData.section_id,
  ]);

  useEffect(() => {
    const fetchClasses = async () => {
      try {
        setLoading(true);
        setFetchingClasses(true);
        const token = localStorage.getItem('token');
        const response = await axios.get(
          `${API_BASE_URL}/masters/classes/`,
          {
            headers: {
              'Authorization': `Bearer ${token}`,
            }
          }
        );
        setClasses(response.data.data);
      } catch (err) {
        console.error('Error fetching classes:', err);
        setError('Failed to fetch classes');
      } finally {
        setFetchingClasses(false);
        setLoading(false);
      }
    };

    fetchClasses();
  }, []);

  useEffect(() => {
    const loadGroupBatchMasters = async () => {
      try {
        setFetchingMasters(true);
        const token = localStorage.getItem('token');
        if (!token) return;
        const [groups, batches] = await Promise.all([
          fetchGroups(token),
          fetchBatches(token),
        ]);
        setMasterGroups(groups);
        setMasterBatches(batches);
      } catch (err) {
        console.error('Error fetching group/batch masters:', err);
      } finally {
        setFetchingMasters(false);
      }
    };

    loadGroupBatchMasters();
  }, []);

  useEffect(() => {
    const fetchCastes = async () => {
      if (!isEditMode) return;

      try {
        setLoading(true);
        setFetchingCastes(true);
        const token = localStorage.getItem('token');
        const response = await axios.get(
          `${API_BASE_URL}/masters/caste/`,
          {
            headers: {
              'Authorization': `Bearer ${token}`,
            }
          }
        );
        setCastes(normalizeApiList(response));
      } catch (err) {
        console.error('Error fetching castes:', err);
        setError('Failed to fetch castes');
      } finally {
        setFetchingCastes(false);
        setLoading(false);
      }
    };

    fetchCastes();
  }, [isEditMode]);

  useEffect(() => {
    const fetchSubCastes = async () => {
      if (!isEditMode || !formData.caste_id) {
        setSubCastes([]);
        return;
      }

      try {
        setLoading(true);
        setFetchingSubCastes(true);
        const token = localStorage.getItem('token');
        const response = await axios.get(
          `${API_BASE_URL}/masters/subcaste/`,
          {
            headers: {
              'Authorization': `Bearer ${token}`,
            }
          }
        );

        // Filter sub-castes based on selected caste
        const filteredSubCastes = normalizeApiList(response).filter(subCaste =>
          subCaste.caste.id === formData.caste_id
        );

        setSubCastes(filteredSubCastes);
      } catch (err) {
        console.error('Error fetching sub-castes:', err);
        setError('Failed to fetch sub-castes');
      } finally {
        setLoading(false);
        setFetchingSubCastes(false);
      }
    };

    fetchSubCastes();
  }, [formData.caste_id, isEditMode]);

  useEffect(() => {
    const fetchEducationalOfficers = async () => {
      if (!isEditMode) return;

      try {
        setLoading(true);
        setFetchingEducationalOfficers(true);
        const token = localStorage.getItem('token');
        const response = await axios.get(
          `${API_BASE_URL}/masters/eduofficer/`,
          {
            headers: {
              'Authorization': `Bearer ${token}`,
            }
          }
        );
        setEducationalOfficers(normalizeApiList(response));
      } catch (err) {
        console.error('Error fetching educational officers:', err);
        setError('Failed to fetch educational officers');
      } finally {
        setFetchingEducationalOfficers(false);
        setLoading(false);
      }
    };

    fetchEducationalOfficers();
  }, [isEditMode]);

  useEffect(() => {
    const fetchSectionsByClass = async () => {
      if (!formData.class_name_id) {
        setAllClassSections([]);
        setSections([]);
        return;
      }

      try {
        setLoading(true);
        setFetchingSections(true);
        const token = localStorage.getItem('token');
        const response = await axios.get(
          `${API_BASE_URL}/masters/sections/?class_name=${formData.class_name_id}`,
          {
            headers: {
              'Authorization': `Bearer ${token}`,
            }
          }
        );

        const sectionsData = Array.isArray(response?.data?.data) ? response.data.data : [];
        setAllClassSections(sectionsData);
      } catch (err) {
        console.error('Error fetching sections:', err);
        setError('Failed to fetch sections');
        setAllClassSections([]);
      } finally {
        setLoading(false);
        setFetchingSections(false);
      }
    };

    fetchSectionsByClass();
  }, [formData.class_name_id]);

  useEffect(() => {
    const sectionMap = new Map();
    allClassSections.forEach((section) => {
      const sectionName = normalizeOptionValue(section.name);
      const sectionGroup = normalizeOptionValue(section.group);
      const sectionBatch = normalizeOptionValue(section.batch);

      const matchesGroup =
        !formData.group ||
        !sectionGroup ||
        sectionGroup === normalizeOptionValue(formData.group);
      const matchesBatch =
        !formData.batch ||
        !sectionBatch ||
        normalizeBatchOptionName(sectionBatch).toLowerCase() ===
          normalizeBatchOptionName(formData.batch).toLowerCase();
      if (!matchesGroup || !matchesBatch || !sectionName) return;

      const dedupeKey = `${sectionName}|${sectionGroup}|${sectionBatch}`;
      if (!sectionMap.has(dedupeKey)) {
        sectionMap.set(dedupeKey, {
          ...section,
          displayName: shouldShowSectionContext
            ? `${sectionName}${sectionGroup ? ` - ${sectionGroup}` : ''}${sectionBatch ? ` (${sectionBatch})` : ''}`
            : sectionName,
        });
      }
    });

    setSections([...sectionMap.values()]);
  }, [allClassSections, formData.group, formData.batch, shouldShowSectionContext]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    const normalizedValue =
      name === 'batch'
        ? normalizeBatchOptionName(value)
        : name === 'group'
          ? normalizeOptionValue(value)
          : value;

    setFormData((prev) => {
      const next = { ...prev, [name]: normalizedValue };

      if (name === 'class_name_id') {
        next.section_id = '';
        next.group = '';
        next.batch = '';
        return next;
      }

      if (name === 'group' || name === 'batch') {
        next.section_id = '';

        if (name === 'group' && prev.batch && sectionGrouping.hasBatches) {
          const batchStillValid = allClassSections.some(
            (section) =>
              normalizeOptionValue(section.group) === normalizedValue &&
              normalizeBatchOptionName(section.batch).toLowerCase() ===
                normalizeBatchOptionName(prev.batch).toLowerCase()
          );
          if (!batchStillValid) next.batch = '';
        }

        if (
          name === 'batch' &&
          prev.group &&
          sectionGrouping.hasGroups &&
          sectionGrouping.hasBatches
        ) {
          const groupStillValid = allClassSections.some(
            (section) =>
              normalizeBatchOptionName(section.batch).toLowerCase() ===
                normalizeBatchOptionName(normalizedValue).toLowerCase() &&
              normalizeOptionValue(section.group) === normalizeOptionValue(prev.group)
          );
          if (!groupStillValid) next.group = '';
        }
      }

      return next;
    });
  };

  const handlePhoneChange = (index, value) => {
    const newPhoneNumbers = [...formData.phone_numbers];
    newPhoneNumbers[index] = value;
    setFormData(prev => ({ ...prev, phone_numbers: newPhoneNumbers }));
  };

  const handleSectionChange = (e) => {
    const selectedSectionId = e.target.value;
    const selectedSection = allClassSections.find((section) => section.id === selectedSectionId);

    if (!selectedSection) {
      setFormData((prev) => ({
        ...prev,
        section_id: '',
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      section_id: selectedSection.id,
      group: normalizeOptionValue(selectedSection.group) || prev.group,
      batch: normalizeBatchOptionName(selectedSection.batch) || prev.batch,
    }));
  };

  const handleCheckboxChange = (e) => {
    const { name, checked } = e.target;
    setFormData(prev => ({ ...prev, [name]: checked }));
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      setFormData(prev => ({ ...prev, photo: file }));

      // Create preview
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleApplicationFormUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      setFormData(prev => ({ ...prev, application_form: file }));

      // Create preview
      const reader = new FileReader();
      reader.onloadend = () => {
        setApplicationFormPreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (!formData.dob?.trim()) {
        setError('Date of Birth is required');
        setLoading(false);
        return;
      }

      if (batchRequired && !normalizeOptionValue(formData.batch)) {
        setError('Batch is required');
        setLoading(false);
        return;
      }

      const apiDob = apiDateToInputValue(formData.dob);
      if (!apiDob || !isValidInputDate(formData.dob)) {
        setError('Please enter a valid Date of Birth');
        setLoading(false);
        return;
      }

      const token = localStorage.getItem('token');
      if (!token) {
        throw new Error('No authentication token found');
      }

      const selectedSection = allClassSections.find((section) => section.id === formData.section_id);
      const finalAcademicYearId = formData.academic_year_id || selectedAcademicYear?.id;
      const resolvedGroup = formData.group || normalizeOptionValue(selectedSection?.group);
      const resolvedBatch =
        normalizeBatchOptionName(formData.batch) ||
        normalizeBatchOptionName(selectedSection?.batch);

      // The batch dropdown works on names (pulled from masters, sections and presets),
      // so resolve the chosen name to its master id here — creating the master on the
      // fly if it doesn't exist yet, same as the bulk-upload batch resolution does.
      let resolvedBatchId = '';
      if (resolvedBatch) {
        try {
          const batchResult = await ensureMasterByName({
            token,
            name: resolvedBatch,
            masters: masterBatches,
            createFn: createBatch,
            refreshFn: fetchBatches,
          });
          resolvedBatchId = batchResult.record.id;
          if (batchResult.created) {
            setMasterBatches(batchResult.masters);
          }
        } catch (batchErr) {
          console.error('Error resolving batch master:', batchErr);
          setError(`Failed to resolve batch "${resolvedBatch}"`);
          setLoading(false);
          return;
        }
      }

      const { body, isMultipart } = prepareStudentRequest(
        formData,
        {
          apiDob,
          academicYearId: finalAcademicYearId,
          resolvedGroup,
          resolvedBatchId,
          isEditMode: Boolean(isEditMode),
          existingInitialFeePaid:
            studentDetail?.initial_fee_paid ?? initialData?.initial_fee_paid,
        },
        {
          photo: formData.photo,
          applicationForm: formData.application_form,
        }
      );

      const headers = {
        Authorization: `Bearer ${token}`,
      };

      if (!isMultipart) {
        headers['Content-Type'] = 'application/json';
      }

      let response;
      if (isEditMode && editStudentId) {
        response = await axios.put(
          `${API_BASE_URL}/masters/students/${editStudentId}/`,
          body,
          { headers }
        );
      } else {
        response = await axios.post(
          `${API_BASE_URL}/masters/students/`,
          body,
          { headers }
        );
      }

      console.log('Student operation successful:', response.data);
      onClose();
      // Pass the updated/new student data directly to onSuccess to avoid an extra GET call
      if (onSuccess) {
        onSuccess(response.data?.data || response.data);
      }

    } catch (err) {
      console.error('Error in student operation:', err);
      setError(formatStudentApiError(err, `Failed to ${isEditMode ? 'update' : 'add'} student`));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, []);

  if (loadingDetails) {
    return (
      <DialogOverlay>
        <DialogContainer>
          <LoadingContainer>
            <Spinner />
            <div style={{ marginTop: 12, fontFamily: 'Roboto, sans-serif', fontSize: 14 }}>
              Loading student details…
            </div>
          </LoadingContainer>
        </DialogContainer>
      </DialogOverlay>
    );
  }

  return (
    <DialogOverlay>
      <DialogContainer>
        <DialogHeader>
          <CircleIconContainer onClick={onClose}>
            <CloseIcon
              src={Add}
              style={{ transform: 'rotate(-45deg)' }}
              alt="Close"
            />
          </CircleIconContainer>
        </DialogHeader>
        <DialogContent>
          {detailsError && (
            <ErrorAlert style={{ background: '#FFF4E5', color: '#8A5A00' }}>
              {detailsError}
            </ErrorAlert>
          )}
          {error && <ErrorAlert>{error}</ErrorAlert>}
          <StudentForm onSubmit={handleSubmit}>
            <ImageUploadContainer>
              {imagePreview ? (
                <label style={{ display: 'contents', cursor: 'pointer' }}>
                  <ImagePreview
                    src={imagePreview}
                    data-photo-box="true"
                    style={{
                      width: '13vh',
                      height: '13vh',
                      borderRadius: '2vh',
                      backgroundColor: '#fff',
                      marginBottom: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      objectFit: 'cover',
                    }}
                    alt="Student Preview"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    style={{ display: 'none' }}
                  />
                </label>
              ) : (
                <label style={{ display: 'contents', cursor: 'pointer' }}>
                  <div
                    data-photo-box="true"
                    style={{
                      width: '13vh',
                      height: '13vh',
                      borderRadius: '2vh',
                      backgroundColor: '#fff',
                      marginBottom: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <span
                      data-photo-hint="true"
                      style={{
                      textAlign: 'center', fontFamily: '"Roboto", sans-serif',
                      fontSize: '0.7vw',
                      letterSpacing: '0.7px'
                    }}>Upload Photo</span>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    style={{ display: 'none' }}
                  />
                </label>
              )}

              <label style={{
                display: 'block',
                marginBottom: '0.6vh',
                fontFamily: '"Roboto", sans-serif',
                marginTop: '0.1vh',
                fontSize: '0.8vw',
                letterSpacing: '0.7px',
                color: '#000'
              }}>
                Add Student Photo
              </label>
            </ImageUploadContainer>

            <div style={{ marginBottom: '2.4vh' }}>
              <input
                type="text"
                name="name"
                placeholder="Name *"
                value={formData.name}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
                required
                maxLength={100}
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <input
                type="text"
                name="admission_no"
                placeholder="Admission No *"
                value={formData.admission_no}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
                required
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <label style={{
                display: 'block',
                marginBottom: '0.6vh',
                fontFamily: '"Roboto", sans-serif',
                marginTop: '-0.6vh',
                fontSize: '0.7vw',
                letterSpacing: '0.7px',
                color: '#626060'
              }}>
                Pen No
              </label>
              <input
                type="text"
                name="pen_no"
                placeholder="Pen No"
                value={formData.pen_no}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <input
                type="number"
                name="committed_fees"
                placeholder='Committed Fees *'
                value={formData.committed_fees}
                onChange={(e) => {
                  // Allow only numbers and decimal point
                  const value = e.target.value.replace(/[^0-9.]/g, '');
                  // Ensure only one decimal point
                  if ((value.match(/\./g) || []).length <= 1) {
                    setFormData(prev => ({ ...prev, committed_fees: value }));
                  }
                }}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
                required
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <input
                type="number"
                name="initial_fee_paid"
                placeholder={isEditMode ? "Initial Fee Paid" : "Initial Fee Paid *"}
                value={formData.initial_fee_paid}
                onChange={(e) => {
                  // Allow only numbers and decimal point
                  const value = e.target.value.replace(/[^0-9.]/g, '');
                  // Ensure only one decimal point
                  if ((value.match(/\./g) || []).length <= 1) {
                    setFormData(prev => ({ ...prev, initial_fee_paid: value }));
                  }
                }}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
                required={!isEditMode}
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <label style={{
                display: 'block',
                marginBottom: '0.6vh',
                fontFamily: '"Roboto", sans-serif',
                marginTop: '-0.6vh',
                fontSize: '0.7vw',
                letterSpacing: '0.7px',
                color: '#626060'
              }}>
                Status *
              </label>
              <BrandSelect
                variant="field"
                aria-label="Status"
                name="status"
                value={formData.status}
                onChange={(e) =>
                  handleChange({ target: { name: 'status', value: e.target.value } })
                }
                options={STATUS_CHOICES.map((status) => ({
                  value: status.value,
                  label: status.label,
                }))}
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <label style={{
                display: 'block',
                marginBottom: '0.6vh',
                fontFamily: '"Roboto", sans-serif',
                marginTop: '-0.6vh',
                fontSize: '0.7vw',
                letterSpacing: '0.7px',
                color: '#626060'
              }}>
                Number of Terms *
              </label>
              <BrandSelect
                variant="field"
                aria-label="Number of Terms"
                value={String(formData.no_of_turns)}
                onChange={(e) =>
                  handleChange({ target: { name: 'no_of_turns', value: e.target.value } })
                }
                options={TERM_OPTIONS.map((num) => ({
                  value: String(num),
                  label: `${num} Term${num !== 1 ? 's' : ''}`,
                }))}
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <input
                type="text"
                name="father_name"
                placeholder="Father's Name *"
                value={formData.father_name}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
                required
                maxLength={100}
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <label style={{
                display: 'block',
                marginBottom: '0.6vh',
                fontFamily: '"Roboto", sans-serif',
                marginTop: '-0.6vh',
                fontSize: '0.7vw',
                letterSpacing: '0.7px',
                color: '#626060'
              }}>
                Date of Admission *
              </label>
              <input
                type="date"
                name="date_of_admission"
                placeholder='Date of Admission *'
                value={formData.date_of_admission}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <label style={{
                display: 'block',
                marginBottom: '0.6vh',
                fontFamily: '"Roboto", sans-serif',
                marginTop: '-0.6vh',
                fontSize: '0.7vw',
                letterSpacing: '0.7px',
                color: '#626060'
              }}>
                Date of Birth *
              </label>
              <input
                type="date"
                name="dob"
                value={formData.dob}
                onChange={handleChange}
                max={new Date().toISOString().split('T')[0]}
                required
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
              />
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <div data-phone-row="true" style={{ display: 'flex', gap: '1vw' }}>
                <input
                  type="tel"
                  value={formData.phone_numbers[0]}
                  onChange={(e) => handlePhoneChange(0, e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.6vw',
                    borderRadius: '0.6vw',
                    border: '1px solid #fff',
                    fontFamily: '"Roboto", sans-serif',
                    fontSize: '0.8vw',
                    letterSpacing: '0.7px'
                  }}
                  placeholder="Primary phone number"
                  required
                />
                <input
                  type="tel"
                  value={formData.phone_numbers[1]}
                  onChange={(e) => handlePhoneChange(1, e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.6vw',
                    borderRadius: '0.6vw',
                    border: '1px solid #fff',
                    fontFamily: '"Roboto", sans-serif',
                    fontSize: '0.8vw',
                    letterSpacing: '0.7px'
                  }}
                  placeholder="Secondary phone number (optional)"
                />
              </div>
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <label style={{
                display: 'block',
                marginBottom: '0.6vh',
                fontFamily: '"Roboto", sans-serif',
                marginTop: '-0.6vh',
                fontSize: '0.7vw',
                letterSpacing: '0.7px',
                color: '#626060'
              }}>
                Academic Year *
              </label>
              <select
                name="academic_year_id"
                value={formData.academic_year_id}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
                required
              >
                <option value="">Select Academic Year</option>
                {academicYears.map((ay) => (
                  <option key={ay.id} value={ay.id}>
                    {ay.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: '2.4vh' }}>
              <select
                name="class_name_id"
                value={formData.class_name_id}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
                disabled={fetchingClasses}
              >
                <option value="">Select Class</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>
              {fetchingClasses && <div>Loading classes...</div>}
            </div>

            {showStudentBatchField && (
              <div style={{ marginBottom: '2.4vh' }}>
                <label style={{
                  display: 'block',
                  marginBottom: '0.6vh',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.7vw',
                  letterSpacing: '0.7px',
                  color: '#626060'
                }}>
                  Batch{batchRequired ? ' *' : ''}
                </label>
                <select
                  name="batch"
                  value={formData.batch}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.6vw',
                    borderRadius: '0.6vw',
                    border: '1px solid #fff',
                    fontFamily: '"Roboto", sans-serif',
                    fontSize: '0.8vw',
                    letterSpacing: '0.7px'
                  }}
                  disabled={fetchingSections || fetchingMasters}
                  required={batchRequired}
                >
                  <option value="">
                    {batchRequired ? 'Select Batch' : 'Select Batch (optional)'}
                  </option>
                  {batchOptions.map((batch) => (
                    <option key={batch} value={batch}>
                      {batch}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {showGroupField && (
              <div style={{ marginBottom: '2.4vh' }}>
                <select
                  name="group"
                  value={formData.group}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.6vw',
                    borderRadius: '0.6vw',
                    border: '1px solid #fff',
                    fontFamily: '"Roboto", sans-serif',
                    fontSize: '0.8vw',
                    letterSpacing: '0.7px'
                  }}
                  disabled={fetchingSections || fetchingMasters}
                >
                  <option value="">Select Group (optional)</option>
                  {availableGroups.map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ marginBottom: '3vh' }}>
              <select
                name="section_id"
                value={formData.section_id}
                onChange={handleSectionChange}
                style={{
                  width: '100%',
                  padding: '0.6vw',
                  borderRadius: '0.6vw',
                  border: '1px solid #fff',
                  fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}
                disabled={!formData.class_name_id || fetchingSections}
              >
                <option value="">Select Section</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.displayName || section.name}
                  </option>
                ))}
              </select>
              {fetchingSections && <div>Loading sections...</div>}
            </div>



            {isEditMode && (
              <div data-checkbox-row="true" style={{ marginBottom: '3vh', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{
                  display: 'flex', alignItems: 'center', gap: '10px', fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}>
                  <Checkbox
                    type="checkbox"
                    name="is_bookes_given"
                    checked={formData.is_bookes_given}
                    onChange={handleCheckboxChange}
                  />
                  Books Given
                </label>

                <label style={{
                  display: 'flex', alignItems: 'center', gap: '10px', fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}>
                  <Checkbox
                    type="checkbox"
                    name="is_uniform_given"
                    checked={formData.is_uniform_given}
                    onChange={handleCheckboxChange}
                  />
                  Uniform Given
                </label>

                <label style={{
                  display: 'flex', alignItems: 'center', gap: '10px', fontFamily: '"Roboto", sans-serif',
                  fontSize: '0.8vw',
                  letterSpacing: '0.7px'
                }}>
                  <Checkbox
                    type="checkbox"
                    name="is_bag_given"
                    checked={formData.is_bag_given}
                    onChange={handleCheckboxChange}
                  />
                  Bag Given
                </label>
              </div>
            )}


            {isEditMode && (
              <>
                <div style={{ marginBottom: '2.4vh' }}>
                  <label style={{
                    display: 'block',
                    marginBottom: '0.6vh',
                    fontFamily: '"Roboto", sans-serif',
                    marginTop: '-0.6vh',
                    fontSize: '0.7vw',
                    letterSpacing: '0.7px',
                    color: '#626060'
                  }}>
                    Student Aadhaar Number
                  </label>
                  <input
                    type="text"
                    name="student_aadhar"
                    placeholder="Student Aadhaar Number"
                    value={formData.student_aadhar}
                    onChange={handleChange}
                    style={{
                      width: '100%',
                      padding: '0.6vw',
                      borderRadius: '0.6vw',
                      border: '1px solid #fff',
                      fontFamily: '"Roboto", sans-serif',
                      fontSize: '0.8vw',
                      letterSpacing: '0.7px'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '2.4vh' }}>
                  <label style={{
                    display: 'block',
                    marginBottom: '0.6vh',
                    fontFamily: '"Roboto", sans-serif',
                    marginTop: '-0.6vh',
                    fontSize: '0.7vw',
                    letterSpacing: '0.7px',
                    color: '#626060'
                  }}>
                    Father's Aadhaar Number
                  </label>
                  <input
                    type="text"
                    name="father_aadhar"
                    placeholder="Father's Aadhaar Number"
                    value={formData.father_aadhar}
                    onChange={handleChange}
                    style={{
                      width: '100%',
                      padding: '0.6vw',
                      borderRadius: '0.6vw',
                      border: '1px solid #fff',
                      fontFamily: '"Roboto", sans-serif',
                      fontSize: '0.8vw',
                      letterSpacing: '0.7px'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '2.4vh' }}>
                  <label style={{
                    display: 'block',
                    marginBottom: '0.6vh',
                    fontFamily: '"Roboto", sans-serif',
                    marginTop: '-0.6vh',
                    fontSize: '0.7vw',
                    letterSpacing: '0.7px',
                    color: '#626060'
                  }}>
                    Mother's Aadhaar Number
                  </label>
                  <input
                    type="text"
                    name="mother_aadhar"
                    placeholder="Mother's Aadhaar Number"
                    value={formData.mother_aadhar}
                    onChange={handleChange}
                    style={{
                      width: '100%',
                      padding: '0.6vw',
                      borderRadius: '0.6vw',
                      border: '1px solid #fff',
                      fontFamily: '"Roboto", sans-serif',
                      fontSize: '0.8vw',
                      letterSpacing: '0.7px'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '2.4vh' }}>
                  <label style={{
                    display: 'block',
                    marginBottom: '0.6vh',
                    fontFamily: '"Roboto", sans-serif',
                    marginTop: '-0.6vh',
                    fontSize: '0.7vw',
                    letterSpacing: '0.7px',
                    color: '#626060'
                  }}>
                    Permanent Address
                  </label>
                  <input
                    type="text"
                    name="permanent_address"
                    placeholder="Permanent Address"
                    value={formData.permanent_address}
                    onChange={handleChange}
                    style={{
                      width: '100%',
                      padding: '0.6vw',
                      borderRadius: '0.6vw',
                      border: '1px solid #fff',
                      fontFamily: '"Roboto", sans-serif',
                      fontSize: '0.8vw',
                      letterSpacing: '0.7px'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '2.4vh' }}>
                  <label style={{
                    display: 'block',
                    marginBottom: '0.6vh',
                    fontFamily: '"Roboto", sans-serif',
                    marginTop: '-0.6vh',
                    fontSize: '0.7vw',
                    letterSpacing: '0.7px',
                    color: '#626060'
                  }}>
                    Correspondent Address
                  </label>
                  <input
                    type="text"
                    name="correcspondent_address"
                    placeholder="Correspondent Address"
                    value={formData.correcspondent_address}
                    onChange={handleChange}
                    style={{
                      width: '100%',
                      padding: '0.6vw',
                      borderRadius: '0.6vw',
                      border: '1px solid #fff',
                      fontFamily: '"Roboto", sans-serif',
                      fontSize: '0.8vw',
                      letterSpacing: '0.7px'
                    }}
                  />
                </div>

                <div style={{ marginBottom: '2.4vh' }}>
                  <label style={{
                    display: 'block',
                    marginBottom: '0.6vh',
                    fontFamily: '"Roboto", sans-serif',
                    marginTop: '-0.6vh',
                    fontSize: '0.7vw',
                    letterSpacing: '0.7px',
                    color: '#626060'
                  }}>
                    Previous School
                  </label>
                  <input
                    type="text"
                    name="previous_school"
                    placeholder="Previous School"
                    value={formData.previous_school}
                    onChange={handleChange}
                    maxLength={100}
                    style={{
                      width: '100%',
                      padding: '0.6vw',
                      borderRadius: '0.6vw',
                      border: '1px solid #fff',
                      fontFamily: '"Roboto", sans-serif',
                      fontSize: '0.8vw',
                      letterSpacing: '0.7px'
                    }}
                  />
                </div>

              </>
            )}
            {isEditMode && (
              <>
                <div data-flex-row="true" style={{ display: 'flex', gap: '1vw', marginBottom: '3vh' }}>
                  <div style={{ flex: 1 }}>
                    <select
                      name="caste_id"
                      value={formData.caste_id}
                      onChange={handleChange}
                      style={{
                        width: '100%',
                        padding: '0.6vw',
                        borderRadius: '0.6vw',
                        border: '1px solid #fff',
                        fontFamily: '"Roboto", sans-serif',
                        fontSize: '0.8vw',
                        letterSpacing: '0.7px'
                      }}
                      disabled={fetchingCastes}
                    >
                      <option value="">Select Caste</option>
                      {castes.map((caste) => (
                        <option key={caste.id} value={caste.id}>
                          {caste.name}
                        </option>
                      ))}
                    </select>
                    {fetchingCastes && <div>Loading castes...</div>}
                  </div>
                  <div style={{ flex: 1 }}>
                    <select
                      name="sub_caste_id"
                      value={formData.sub_caste_id}
                      onChange={handleChange}
                      style={{
                        width: '100%',
                        padding: '0.6vw',
                        borderRadius: '0.6vw',
                        border: '1px solid #fff',
                        fontFamily: '"Roboto", sans-serif',
                        fontSize: '0.8vw',
                        letterSpacing: '0.7px'
                      }}
                      disabled={!formData.caste_id || fetchingSubCastes}
                    >
                      <option value="">Select Sub-Caste</option>
                      {subCastes.map((subCaste) => (
                        <option key={subCaste.id} value={subCaste.id}>
                          {subCaste.name}
                        </option>
                      ))}
                    </select>
                    {fetchingSubCastes && <div>Loading sub-castes...</div>}
                  </div>
                </div>

                <div style={{ marginBottom: '2.4vh' }}>
                  <select
                    name="educational_officer_id"
                    value={formData.educational_officer_id}
                    onChange={handleChange}
                    style={{
                      width: '100%',
                      padding: '0.6vw',
                      borderRadius: '0.6vw',
                      border: '1px solid #fff',
                      fontFamily: '"Roboto", sans-serif',
                      fontSize: '0.8vw',
                      letterSpacing: '0.7px'
                    }}
                    disabled={fetchingEducationalOfficers}
                  >
                    <option value="">Select Educational Officer</option>
                    {educationalOfficers.map((officer) => (
                      <option key={officer.id} value={officer.id}>
                        {officer.name}
                      </option>
                    ))}
                  </select>
                  {fetchingEducationalOfficers && <div>Loading educational officers...</div>}
                </div>

                <div style={{ marginBottom: '2.4vh' }}>
                  <label style={{
                    display: 'block',
                    marginBottom: '0.6vh',
                    fontFamily: '"Roboto", sans-serif',
                    fontSize: '0.8vw',
                    letterSpacing: '0.7px',
                    color: '#000'
                  }}>
                    Application Form
                  </label>
                  {applicationFormPreview ? (
                    <div style={{ marginBottom: '10px' }}>
                      <a
                        href={applicationFormPreview}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          color: 'var(--color-primary)',
                          textDecoration: 'none',
                          fontSize: '0.8vw'
                        }}
                      >
                        View Current Application Form
                      </a>
                    </div>
                  ) : null}
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,image/*"
                    onChange={handleApplicationFormUpload}
                    style={{
                      width: '100%',
                      padding: '0.6vw',
                      borderRadius: '0.6vw',
                      border: '1px solid #fff',
                      fontFamily: '"Roboto", sans-serif',
                      fontSize: '0.8vw',
                      letterSpacing: '0.7px'
                    }}
                  />
                </div>


              </>
            )}

            <button
              type="submit"
              style={{
                width: '100%',
                padding: '0.6vw',
                borderRadius: '0.6vw',
                backgroundColor: 'var(--color-primary)',
                border: '1px solid var(--color-primary)',
                fontFamily: '"Roboto", sans-serif',
                fontSize: '0.8vw',
                letterSpacing: '0.7px',
                marginBottom: '5vh',
                cursor: 'pointer',
              }}
              disabled={loading}
            >
              {loading ? (isEditMode ? 'Updating...' : 'Adding...') : (isEditMode ? 'Update Student' : 'Add Student')}
            </button>
          </StudentForm>
        </DialogContent>
      </DialogContainer>
    </DialogOverlay>
  );
};

export default AddStudentDialog;