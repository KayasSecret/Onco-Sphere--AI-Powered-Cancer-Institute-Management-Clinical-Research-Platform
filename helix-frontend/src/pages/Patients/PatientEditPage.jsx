import { useForm, Controller } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { useDispatch, useSelector } from 'react-redux'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useEffect, useState } from 'react'
import {
  fetchPatientDetailThunk,
  updatePatientThunk,
  selectSelectedPatient,
  selectPatientStatus,
} from '../../redux/slices/patientSlice'
import FormField from '../../components/FormField'
import { Input } from '../../components/ui/input'
import { Textarea } from '../../components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select'
import { Label } from '../../components/ui/label'
import { toast } from 'sonner'
import PhotoSelector from '../../components/PhotoSelector'
import StatusBadge from '../../components/StatusBadge'
import { cancerHierarchy, cancerCategories } from '../../config/cancerHierarchy'
import DatePicker from '../../components/DatePicker'
import { phoneRegex, emailRegex } from '../../lib/validation'
import { getAvatarInitial, useAvatarSource } from '../../lib/utils'
import {
  RiUserHeartLine,
  RiContactsBook2Line,
  RiMicroscopeLine,
  RiCheckLine,
  RiUser3Line,
  RiPhoneLine,
  RiMailLine,
  RiMapPinLine,
  RiShieldUserLine,
  RiStethoscopeLine,
  RiUploadCloud2Line,
  RiArrowLeftLine,
  RiArrowRightLine,
  RiCheckDoubleLine,
  RiFolderUserLine,
  RiPulseLine,
} from 'react-icons/ri'
import './PatientRegisterPage.css'

const schema = yup.object({
  full_name: yup.string().trim().min(2, 'Name must be at least 2 characters').required('Name is required'),
  date_of_birth: yup
    .mixed()
    .test('is-valid-dob', 'Date of Birth is required', function (val) {
      if (!val) return this.createError({ message: 'Date of Birth is required' })
      const d = val instanceof Date ? val : new Date(val)
      if (isNaN(d.getTime())) return this.createError({ message: 'Please select a valid date' })
      if (d.getFullYear() < 1900) return this.createError({ message: 'Year cannot be earlier than 1900' })
      if (d > new Date()) return this.createError({ message: 'Date of Birth cannot be in the future' })
      return true
    }),
  gender: yup.string().required('Gender is required'),
  blood_group: yup.string().nullable(),
  photo_url: yup.string().nullable(),
  phone: yup
    .string()
    .trim()
    .required('Phone number is required')
    .matches(phoneRegex, 'Enter a valid 10-digit Indian mobile number'),
  email: yup
    .string()
    .trim()
    .nullable()
    .transform((v, o) => (o === '' ? null : v))
    .matches(emailRegex, 'Enter a valid email address'),
  address: yup.string().min(5, 'Enter detailed address').required('Address is required'),
  emergency_contact_name: yup.string().nullable(),
  emergency_contact_phone: yup
    .string()
    .trim()
    .nullable()
    .transform((v, o) => (o === '' ? null : v))
    .matches(phoneRegex, 'Enter a valid 10-digit Indian mobile number'),
  emergency_contact_relationship: yup.string().nullable(),
  department: yup.string().nullable(),
  assigned_doctor: yup.string().nullable(),
  primary_diagnosis: yup.string().nullable(),
  cancer_category: yup.string().nullable(),
  cancer_type: yup.string().nullable(),
  cancer_stage: yup.string().nullable(),
  treatment_status: yup.string().nullable(),
  admission_date: yup.mixed().nullable(),
})

const EDIT_STEPS = [
  { step: 1, code: 'STEP 01', label: 'Identity', icon: RiUserHeartLine },
  { step: 2, code: 'STEP 02', label: 'Contact', icon: RiContactsBook2Line },
  { step: 3, code: 'STEP 03', label: 'Clinical', icon: RiMicroscopeLine },
]

const STEP_FIELDS = {
  1: ['full_name', 'date_of_birth', 'gender', 'blood_group', 'photo_url'],
  2: ['phone', 'email', 'address', 'emergency_contact_name', 'emergency_contact_phone', 'emergency_contact_relationship'],
  3: ['department', 'assigned_doctor', 'cancer_category', 'cancer_type', 'cancer_stage', 'treatment_status'],
}

export default function PatientEditPage() {
  const { id } = useParams()
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const patient = useSelector(selectSelectedPatient)
  const status = useSelector(selectPatientStatus)
  const [activeStep, setActiveStep] = useState(1)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isValidatingStep, setIsValidatingStep] = useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    control,
    trigger,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(schema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  })

  useEffect(() => {
    dispatch(fetchPatientDetailThunk(id))
  }, [dispatch, id])

  useEffect(() => {
    if (patient) {
      reset({
        ...patient,
        date_of_birth: patient.date_of_birth ? patient.date_of_birth.split('T')[0] : '',
        admission_date: patient.admission_date ? patient.admission_date.split('T')[0] : '',
      })
    }
  }, [patient, reset])

  const formValues = watch()
  const { avatarSrc, hasValidImage, handleImageError } = useAvatarSource(formValues.photo_url)
  const patientInitial = getAvatarInitial(
    formValues.full_name || patient?.full_name,
    formValues.email || patient?.email,
    'P'
  )

  // ── Step navigation ──────────────────────────────────────────────────────────
  const nextStep = async () => {
    if (isValidatingStep) return
    const fieldsToValidate = STEP_FIELDS[activeStep]
    if (fieldsToValidate) {
      setIsValidatingStep(true)
      try {
        const isValid = await trigger(fieldsToValidate)
        if (!isValid) return
      } finally {
        setIsValidatingStep(false)
      }
    }
    setActiveStep((prev) => Math.min(prev + 1, 3))
  }

  const prevStep = () => setActiveStep((prev) => Math.max(prev - 1, 1))

  const handleStepClick = async (targetStep) => {
    if (targetStep === activeStep || isValidatingStep) return
    if (targetStep < activeStep) {
      setActiveStep(targetStep)
      return
    }
    const fieldsToValidate = STEP_FIELDS[activeStep]
    if (fieldsToValidate) {
      setIsValidatingStep(true)
      try {
        const isValid = await trigger(fieldsToValidate)
        if (isValid) setActiveStep(targetStep)
      } finally {
        setIsValidatingStep(false)
      }
    }
  }

  // ── Final submit — called ONLY when user clicks "Save Record Changes" on step 3 ──
  const handleFinalSubmit = handleSubmit(
    async (data) => {
      if (isSubmitting) return // guard against double-click
      setIsSubmitting(true)

      const formatDate = (val) => {
        if (!val || val === '') return null
        if (val instanceof Date) {
          const y = val.getFullYear()
          const m = String(val.getMonth() + 1).padStart(2, '0')
          const d = String(val.getDate()).padStart(2, '0')
          return `${y}-${m}-${d}`
        }
        return val
      }

      // Exclude read-only metadata fields from update payload
      const { id: _id, patient_code: _code, created_at: _ca, updated_at: _ua, ...cleanData } = data

      const formattedData = {
        ...cleanData,
        date_of_birth: formatDate(cleanData.date_of_birth),
        admission_date: formatDate(cleanData.admission_date),
        discharge_date: formatDate(cleanData.discharge_date),
        email: cleanData.email && cleanData.email.trim() !== '' ? cleanData.email.trim() : null,
        phone: cleanData.phone ? cleanData.phone.trim() : '',
        blood_group: cleanData.blood_group || '',
        photo_url: cleanData.photo_url || '',
        // Emergency contact: send empty string instead of null (DB column is NOT NULL)
        emergency_contact_name: cleanData.emergency_contact_name || '',
        emergency_contact_phone: cleanData.emergency_contact_phone || '',
        emergency_contact_relationship: cleanData.emergency_contact_relationship || '',
        medical_notes: cleanData.medical_notes || '',
        remarks: cleanData.remarks || '',
      }

      try {
        await dispatch(updatePatientThunk({ id, data: formattedData })).unwrap()
        toast.success('Patient record updated successfully.')
        navigate(`/patients/${id}`)
      } catch (err) {
        toast.error(typeof err === 'string' ? err : 'Failed to update patient record.')
      } finally {
        setIsSubmitting(false)
      }
    },
    // onError: jump to first step that has a validation error
    (formErrors) => {
      for (let step = 1; step <= 3; step++) {
        const stepFields = STEP_FIELDS[step]
        if (stepFields && stepFields.some((f) => formErrors[f])) {
          setActiveStep(step)
          break
        }
      }
    }
  )

  if (status === 'loading' && !patient) {
    return (
      <div className="w-full max-w-[1440px] mx-auto space-y-3">
        <div className="onco-wiz-banner !py-3 !px-5 h-20 animate-pulse" />
        <div className="onco-wiz-stepper !py-2 !px-5 h-14 animate-pulse" />
        <div className="onco-wiz-card h-80 animate-pulse" />
      </div>
    )
  }

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-3 pb-2">
      {/* ── Compact Header & Breadcrumb Banner ──────────────────────────── */}
      <div className="onco-wiz-banner !py-3 !px-4 sm:!px-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-1 min-w-0">
            {/* Breadcrumb Navigation */}
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-secondary"
            >
              <Link
                to="/dashboard"
                className="font-semibold text-brand-blue dark:text-sky-400 hover:underline transition-colors"
              >
                Dashboard
              </Link>
              <span className="opacity-40">/</span>
              <Link
                to="/patients"
                className="font-semibold text-brand-blue dark:text-sky-400 hover:underline transition-colors"
              >
                Patient Register
              </Link>
              <span className="opacity-40">/</span>
              <Link
                to={`/patients/${id}`}
                className="font-semibold text-ink-primary hover:text-brand-blue dark:hover:text-sky-400 hover:underline transition-colors truncate max-w-[150px] sm:max-w-[260px]"
              >
                {patient?.full_name || 'Patient Profile'}
              </Link>
              <span className="opacity-40">/</span>
              <span className="text-ink-secondary font-medium">Edit</span>
            </nav>

            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-lg sm:text-xl font-extrabold text-ink-primary tracking-tight leading-tight">
                Edit Patient Profile
              </h1>
              {patient?.patient_code && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-mono text-[11px] font-bold bg-brand-blue/10 dark:bg-sky-500/15 text-brand-blue dark:text-sky-300 border border-brand-blue/25">
                  <RiFolderUserLine size={12} className="shrink-0" />
                  {patient.patient_code}
                </span>
              )}
              <span className="hidden lg:inline text-xs text-ink-secondary border-l border-surface-border pl-2.5">
                Update patient information, contact details, and clinical records.
              </span>
            </div>

            <p className="lg:hidden text-xs text-ink-secondary">
              Update patient information, contact details, and clinical records.
            </p>
          </div>

          <Link
            to={`/patients/${id}`}
            className="onco-wiz-btn-back !h-9 !px-3.5 text-xs self-start sm:self-center shrink-0"
          >
            <RiArrowLeftLine size={14} />
            <span>View Profile</span>
          </Link>
        </div>
      </div>

      {/* ── Compact Connected Three-Step Progress Stepper ───────────────── */}
      <div className="onco-wiz-stepper !py-2 !px-3 sm:!px-5">
        <div className="flex items-center justify-between gap-1.5 sm:gap-4">
          {EDIT_STEPS.map((item, idx) => {
            const isComplete = item.step < activeStep
            const isActive = item.step === activeStep
            const StepIcon = item.icon

            return (
              <div key={item.step} className="flex items-center flex-1 last:flex-none min-w-0">
                <button
                  type="button"
                  onClick={() => handleStepClick(item.step)}
                  aria-current={isActive ? 'step' : undefined}
                  className={[
                    'group flex items-center gap-2 sm:gap-2.5 px-2 py-1 sm:px-3 sm:py-1.5 rounded-xl border transition-all duration-200 cursor-pointer text-left shrink-0',
                    isActive
                      ? 'bg-brand-blue/8 dark:bg-sky-500/15 border-brand-blue/30 dark:border-sky-400/40 shadow-2xs'
                      : isComplete
                      ? 'bg-emerald-500/5 border-emerald-500/20 hover:bg-emerald-500/10'
                      : 'border-transparent hover:bg-surface-hover/70',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 transition-all duration-200',
                      isActive
                        ? 'bg-brand-blue text-white shadow-sm ring-3 ring-brand-blue/15 dark:ring-sky-400/20'
                        : isComplete
                        ? 'bg-emerald-500 text-white shadow-2xs'
                        : 'bg-surface-hover text-ink-secondary border border-surface-border',
                    ].join(' ')}
                  >
                    {isComplete ? <RiCheckLine size={15} /> : `0${item.step}`}
                  </span>

                  <div className="min-w-0 flex items-center gap-2">
                    <span
                      className={[
                        'hidden md:inline text-[10px] font-bold uppercase tracking-wider leading-none',
                        isActive
                          ? 'text-brand-blue dark:text-sky-400'
                          : isComplete
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-ink-disabled',
                      ].join(' ')}
                    >
                      {item.code}
                    </span>
                    <span
                      className={[
                        'flex items-center gap-1.5 text-xs sm:text-sm font-bold truncate',
                        isActive
                          ? 'text-ink-primary'
                          : isComplete
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-ink-secondary group-hover:text-ink-primary',
                      ].join(' ')}
                    >
                      <StepIcon size={14} className="hidden sm:inline shrink-0 opacity-80" />
                      {item.label}
                    </span>
                  </div>
                </button>

                {/* Connecting Progress Line */}
                {idx < EDIT_STEPS.length - 1 && (
                  <div className="flex-1 mx-1.5 sm:mx-3 h-[2px] rounded-full bg-surface-border overflow-hidden">
                    <div
                      className={[
                        'h-full rounded-full transition-all duration-500 ease-out',
                        activeStep > item.step
                          ? 'w-full bg-emerald-500'
                          : activeStep === item.step
                          ? 'w-1/2 bg-brand-blue'
                          : 'w-0 bg-transparent',
                      ].join(' ')}
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/*
        ─────────────────────────────────────────────────────────────────────────
        IMPORTANT: The <form> element has NO onSubmit handler.
        Form submission is 100% controlled via the "Save Record Changes" button's
        onClick which calls handleFinalSubmit() programmatically.
        ─────────────────────────────────────────────────────────────────────────
      */}
      <form
        onSubmit={(e) => e.preventDefault()}
        noValidate
        className="onco-wiz-card p-4 sm:px-6 sm:py-4 space-y-3.5"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
            e.preventDefault()
            if (activeStep < 3) nextStep()
          }
        }}
      >
        {/* ══════════════════════════════════════════════════════════════════
            STEP 1: IDENTITY (Personal Information)
        ══════════════════════════════════════════════════════════════════ */}
        {activeStep === 1 && (
          <div className="onco-step-panel space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-surface-border/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-brand-blue/10 dark:bg-sky-500/15 border border-brand-blue/20 flex items-center justify-center text-brand-blue dark:text-sky-300 shrink-0">
                  <RiUserHeartLine size={16} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-ink-primary leading-tight">
                    Personal Information
                  </h2>
                  <p className="text-[11px] text-ink-secondary">
                    Manage the patient&apos;s basic identity and demographic information.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-medium text-ink-secondary bg-surface-base border border-surface-border px-2.5 py-0.5 rounded-md self-start sm:self-center">
                Fields marked <span className="text-status-critical font-bold">*</span> required
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-3">
              <FormField label="Full Name" error={errors.full_name?.message} required>
                <div className="onco-input-wrap">
                  <RiUser3Line size={15} className="onco-input-icon" />
                  <Input
                    placeholder="Enter patient's full name"
                    className="onco-field-input !h-10 pl-9"
                    {...register('full_name')}
                  />
                </div>
              </FormField>

              <Controller
                name="date_of_birth"
                control={control}
                render={({ field }) => (
                  <DatePicker
                    label="Date of Birth"
                    required
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.date_of_birth?.message}
                    maxDate={new Date()}
                    className="onco-field-input !h-10"
                  />
                )}
              />

              <FormField label="Gender" error={errors.gender?.message} required>
                <Select
                  value={formValues.gender || ''}
                  onValueChange={(val) => setValue('gender', val, { shouldValidate: true })}
                >
                  <SelectTrigger className="onco-field-input !h-10 bg-surface-card">
                    <SelectValue placeholder="Select Gender" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface-card">
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Blood Group" error={errors.blood_group?.message}>
                <Select
                  value={formValues.blood_group || ''}
                  onValueChange={(val) => setValue('blood_group', val)}
                >
                  <SelectTrigger className="onco-field-input !h-10 bg-surface-card">
                    <SelectValue placeholder="Select Blood Group" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface-card">
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                      <SelectItem key={bg} value={bg}>
                        {bg}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </div>

            {/* Compact Horizontal Profile Photo Upload */}
            <div className="space-y-1">
              <Label className="text-ink-primary text-xs font-semibold block">
                Profile Photo
              </Label>
              <PhotoSelector
                value={formValues.photo_url}
                onChange={(url) => setValue('photo_url', url)}
                customTrigger={({ openModal }) => (
                  <div className="onco-photo-tile !py-2 !px-3.5 flex-col sm:flex-row items-start sm:items-center">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-brand-navy to-brand-blue border-2 border-surface-card shadow-xs overflow-hidden flex items-center justify-center text-sm font-extrabold text-white shrink-0">
                        {hasValidImage ? (
                          <img
                            src={avatarSrc}
                            alt={patientInitial}
                            onError={handleImageError}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span>{patientInitial}</span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs font-bold text-ink-primary truncate">
                            {hasValidImage ? 'Profile Photo Selected' : 'No Profile Photo Uploaded'}
                          </p>
                          {hasValidImage && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                              <RiCheckLine size={10} />
                              Ready
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-ink-secondary truncate">
                          Upload a JPG or PNG image, or capture directly via camera.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={openModal}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-card hover:bg-surface-hover text-brand-blue dark:text-sky-300 border border-brand-blue/25 transition-colors shrink-0 cursor-pointer shadow-2xs"
                    >
                      <RiUploadCloud2Line size={14} />
                      <span>{hasValidImage ? 'Replace Photo' : 'Upload Photo'}</span>
                    </button>
                  </div>
                )}
              />
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            STEP 2: CONTACT (Contact Details + Emergency Contact)
        ══════════════════════════════════════════════════════════════════ */}
        {activeStep === 2 && (
          <div className="onco-step-panel space-y-3.5">
            <div className="flex items-center gap-2.5 pb-2.5 border-b border-surface-border/70">
              <div className="w-8 h-8 rounded-lg bg-brand-blue/10 dark:bg-sky-500/15 border border-brand-blue/20 flex items-center justify-center text-brand-blue dark:text-sky-300 shrink-0">
                <RiContactsBook2Line size={16} />
              </div>
              <div>
                <h2 className="text-sm font-bold text-ink-primary leading-tight">
                  Contact Information
                </h2>
                <p className="text-[11px] text-ink-secondary">
                  Manage the patient&apos;s contact and emergency communication details.
                </p>
              </div>
            </div>

            {/* Section A: Contact Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-3">
              <FormField label="Phone Number" error={errors.phone?.message} required>
                <div className="onco-input-wrap">
                  <RiPhoneLine size={15} className="onco-input-icon" />
                  <Input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="9876543210"
                    className="onco-field-input !h-10 pl-9 font-mono"
                    {...register('phone', {
                      onChange: (e) => {
                        e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10)
                      },
                    })}
                  />
                </div>
              </FormField>

              <FormField label="Email Address" error={errors.email?.message}>
                <div className="onco-input-wrap">
                  <RiMailLine size={15} className="onco-input-icon" />
                  <Input
                    type="email"
                    placeholder="patient@example.com"
                    className="onco-field-input !h-10 pl-9"
                    {...register('email')}
                  />
                </div>
              </FormField>

              <div className="md:col-span-2">
                <FormField label="Residential Address" error={errors.address?.message} required>
                  <div className="relative">
                    <RiMapPinLine
                      size={15}
                      className="absolute left-3.5 top-2.5 text-ink-secondary pointer-events-none"
                    />
                    <Textarea
                      rows={2}
                      placeholder="Enter street address, city, state, and postal code"
                      className="min-h-[58px] pl-9 py-2 rounded-xl bg-surface-base/55 dark:bg-slate-900/55 border-surface-border focus-visible:border-brand-blue focus-visible:ring-2 focus-visible:ring-brand-blue/15 text-sm"
                      {...register('address')}
                    />
                  </div>
                </FormField>
              </div>
            </div>

            {/* Section B: Emergency Contact (Compact Secondary Card) */}
            <div className="rounded-xl border border-surface-border/85 bg-surface-base/55 dark:bg-slate-900/40 p-3 sm:px-4 sm:py-3 space-y-2.5">
              <div className="flex items-center gap-2 pb-2 border-b border-surface-border/70">
                <div className="w-6 h-6 rounded-md bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                  <RiShieldUserLine size={14} />
                </div>
                <h3 className="text-xs font-bold text-ink-primary">
                  Emergency Contact
                </h3>
                <span className="hidden sm:inline text-[11px] text-ink-secondary">
                  — Primary caregiver or next-of-kin
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-2.5">
                <FormField label="Contact Name" error={errors.emergency_contact_name?.message}>
                  <Input
                    placeholder="Full name"
                    className="onco-field-input !h-10 bg-surface-card"
                    {...register('emergency_contact_name')}
                  />
                </FormField>

                <FormField label="Contact Phone" error={errors.emergency_contact_phone?.message}>
                  <Input
                    type="tel"
                    inputMode="numeric"
                    placeholder="9876543210"
                    maxLength={10}
                    className="onco-field-input !h-10 bg-surface-card font-mono"
                    {...register('emergency_contact_phone')}
                    onChange={(e) => {
                      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10)
                      register('emergency_contact_phone').onChange(e)
                    }}
                  />
                </FormField>

                <FormField label="Relationship" error={errors.emergency_contact_relationship?.message}>
                  <Input
                    placeholder="e.g. Spouse, Parent"
                    className="onco-field-input !h-10 bg-surface-card"
                    {...register('emergency_contact_relationship')}
                  />
                </FormField>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            STEP 3: CLINICAL (Clinical & Diagnosis Information)
        ══════════════════════════════════════════════════════════════════ */}
        {activeStep === 3 && (
          <div className="onco-step-panel space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-surface-border/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-brand-blue/10 dark:bg-sky-500/15 border border-brand-blue/20 flex items-center justify-center text-brand-blue dark:text-sky-300 shrink-0">
                  <RiMicroscopeLine size={16} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-ink-primary leading-tight">
                    Clinical &amp; Diagnosis Information
                  </h2>
                  <p className="text-[11px] text-ink-secondary">
                    Update the patient&apos;s clinical classification, diagnosis, and treatment information.
                  </p>
                </div>
              </div>

              {formValues.treatment_status && (
                <div className="self-start sm:self-center">
                  <StatusBadge status={formValues.treatment_status} />
                </div>
              )}
            </div>

            {/* Compact Clinical Summary Strip */}
            <div className="onco-diag-strip !py-1.5 !px-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
                <RiPulseLine size={14} className="text-brand-blue dark:text-sky-400 shrink-0" />
                <span>Active Clinical Classification</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded bg-surface-card border border-surface-border text-ink-primary font-semibold">
                  Dept: {formValues.department || 'Unassigned'}
                </span>
                <span className="px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/25 text-indigo-700 dark:text-indigo-300 font-bold">
                  Stage: {formValues.cancer_stage || 'Unstaged'}
                </span>
              </div>
            </div>

            {/* Wide 2-Column Clinical Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-3">
              <FormField label="Clinical Department" error={errors.department?.message}>
                <Select
                  value={formValues.department || ''}
                  onValueChange={(val) => setValue('department', val)}
                >
                  <SelectTrigger className="onco-field-input !h-10 bg-surface-card">
                    <SelectValue placeholder="Select Department" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface-card">
                    {['Oncology', 'Hematology', 'Radiology', 'Pathology', 'Clinical Trials'].map((dept) => (
                      <SelectItem key={dept} value={dept}>
                        {dept}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Assigned Doctor" error={errors.assigned_doctor?.message}>
                <div className="onco-input-wrap">
                  <RiStethoscopeLine size={15} className="onco-input-icon" />
                  <Input
                    placeholder="Dr. James Okafor (Optional)"
                    className="onco-field-input !h-10 pl-9"
                    {...register('assigned_doctor')}
                  />
                </div>
              </FormField>

              <FormField label="Cancer Category" error={errors.cancer_category?.message}>
                <Select
                  value={formValues.cancer_category || ''}
                  onValueChange={(val) => {
                    setValue('cancer_category', val)
                    setValue('cancer_type', '') // Reset cancer type on category change
                  }}
                >
                  <SelectTrigger className="onco-field-input !h-10 bg-surface-card">
                    <SelectValue placeholder="Select Category" />
                  </SelectTrigger>
                  <SelectContent
                    position="popper"
                    side="bottom"
                    sideOffset={4}
                    className="bg-surface-card max-h-[250px] overflow-y-auto"
                  >
                    {cancerCategories.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Cancer Type" error={errors.cancer_type?.message}>
                <Select
                  value={formValues.cancer_type || ''}
                  onValueChange={(val) => setValue('cancer_type', val)}
                  disabled={!formValues.cancer_category}
                >
                  <SelectTrigger className="onco-field-input !h-10 bg-surface-card">
                    <SelectValue
                      placeholder={
                        formValues.cancer_category ? 'Select Cancer Type' : 'Choose Category First'
                      }
                    />
                  </SelectTrigger>
                  <SelectContent
                    position="popper"
                    side="bottom"
                    sideOffset={4}
                    className="bg-surface-card max-h-[250px] overflow-y-auto"
                  >
                    {formValues.cancer_category &&
                      cancerHierarchy[formValues.cancer_category]?.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Cancer Stage" error={errors.cancer_stage?.message}>
                <Select
                  value={formValues.cancer_stage || ''}
                  onValueChange={(val) => setValue('cancer_stage', val)}
                >
                  <SelectTrigger className="onco-field-input !h-10 bg-surface-card">
                    <SelectValue placeholder="Select Stage" />
                  </SelectTrigger>
                  <SelectContent
                    position="popper"
                    side="bottom"
                    sideOffset={4}
                    className="bg-surface-card"
                  >
                    {['Stage 0', 'Stage I', 'Stage II', 'Stage III', 'Stage IV'].map((stg) => (
                      <SelectItem key={stg} value={stg}>
                        {stg}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Treatment Status" error={errors.treatment_status?.message}>
                <Select
                  value={formValues.treatment_status || ''}
                  onValueChange={(val) => setValue('treatment_status', val)}
                >
                  <SelectTrigger className="onco-field-input !h-10 bg-surface-card">
                    <SelectValue placeholder="Select Status" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface-card">
                    {[
                      'Newly Diagnosed',
                      'Under Treatment',
                      'In Remission',
                      'Palliative',
                      'Discharged',
                    ].map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </div>
          </div>
        )}

        {/* ── Compact Form Wizard Navigation Footer ──────────────────────── */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 border-t border-surface-border/80 pt-3.5">
          <button
            type="button"
            className="onco-wiz-btn-back !h-9 w-full sm:w-auto"
            onClick={prevStep}
            disabled={activeStep === 1}
          >
            <RiArrowLeftLine size={15} />
            <span>Back</span>
          </button>

          {activeStep < 3 ? (
            <button
              type="button"
              disabled={isValidatingStep}
              className="onco-wiz-btn-primary !h-9 w-full sm:w-auto"
              onClick={nextStep}
            >
              {isValidatingStep ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Validating…</span>
                </>
              ) : (
                <>
                  <span>Continue</span>
                  <RiArrowRightLine size={16} />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={isSubmitting}
              className="onco-wiz-btn-primary !h-9 w-full sm:w-auto"
              onClick={handleFinalSubmit}
            >
              {isSubmitting ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Saving Changes…</span>
                </>
              ) : (
                <>
                  <RiCheckDoubleLine size={16} />
                  <span>Save Record Changes</span>
                </>
              )}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
