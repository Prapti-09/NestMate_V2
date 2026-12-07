import { z } from 'zod';
import {
  BillAllocationRule,
  ComplaintCategory,
  ComplaintStatus,
  DepositTransactionType,
  FurnishingType,
  OccupancyType,
  PropertyStatus,
  PropertyType,
  RentalOfferType,
  RoomStatus,
  UserRole,
  VerificationStatus,
} from './enums';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password cannot exceed 128 characters')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const registerSchema = z.object({
  email: z.string().trim().email().max(160),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{9,14}$/, 'Enter a valid mobile number with country code or 10-digit Indian mobile')
    .optional(),
  fullName: z.string().trim().min(2).max(120),
  password: passwordSchema,
  role: z.enum([UserRole.STUDENT, UserRole.OWNER]),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const verifyCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16),
  password: passwordSchema,
});

export const updateStudentProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/).optional(),
  collegeName: z.string().trim().max(160).optional(),
  courseYear: z.string().trim().max(80).optional(),
  preferredLocalities: z.array(z.string().trim().max(80)).max(10).optional(),
  budgetMinInr: z.number().nonnegative().max(500000).optional(),
  budgetMaxInr: z.number().nonnegative().max(500000).optional(),
  bio: z.string().trim().max(800).optional(),
  emergencyContactName: z.string().trim().max(120).optional(),
  emergencyContactRelation: z.string().trim().max(60).optional(),
});

export const updateOwnerProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/).optional(),
  displayName: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().max(800).optional(),
  addressLine: z.string().trim().max(240).optional(),
  locality: z.string().trim().max(80).optional(),
  allowPhoneDisclosureOnConfirmation: z.boolean().optional(),
});

export const createPropertySchema = z.object({
  title: z.string().trim().min(5).max(160),
  description: z.string().trim().min(20).max(4000),
  propertyType: z.nativeEnum(PropertyType),
  rentalOfferType: z.nativeEnum(RentalOfferType).default(RentalOfferType.ROOM_WISE),
  locality: z.string().trim().min(2).max(100),
  pinCode: z.string().trim().regex(/^\d{6}$/, 'PIN code must be 6 digits'),
  addressLine: z.string().trim().min(5).max(300),
  addressDisclosurePolicy: z
    .enum(['LOCALITY_ONLY_PUBLIC', 'FULL_AFTER_CONFIRMATION'])
    .default('LOCALITY_ONLY_PUBLIC'),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  furnishing: z.nativeEnum(FurnishingType),
  minimumStayMonths: z.number().int().min(1).max(60).default(1),
  houseRules: z.string().trim().max(2000).optional(),
  amenityCodes: z.array(z.string().trim().max(60)).max(30).default([]),
});

export const updatePropertySchema = createPropertySchema.partial();

export const createRoomSchema = z.object({
  name: z.string().trim().min(1).max(80),
  isWholePropertyUnit: z.boolean().default(false),
  occupancyType: z.nativeEnum(OccupancyType),
  capacity: z.number().int().min(1).max(12),
  monthlyRentInr: z.number().positive().max(500000),
  securityDepositInr: z.number().nonnegative().max(2000000),
  furnishing: z.nativeEnum(FurnishingType),
  status: z.nativeEnum(RoomStatus).default(RoomStatus.AVAILABLE),
  description: z.string().trim().max(1000).optional(),
  amenityCodes: z.array(z.string().trim().max(60)).max(30).default([]),
});

export const updateRoomSchema = createRoomSchema.partial();

export const createRoomBlockoutSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(3).max(300),
});

export const createRentalRequestSchema = z.object({
  moveInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  moveOutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expectedMonths: z.number().int().min(1).max(60),
  studentMessage: z.string().trim().max(1500).optional(),
  budgetMonthlyInr: z.number().positive().max(500000).optional(),
});

export const proposeTermsSchema = z.object({
  monthlyRentInr: z.number().positive().max(500000),
  securityDepositInr: z.number().nonnegative().max(2000000),
  moveInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  moveOutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rentDueDay: z.number().int().min(1).max(28).default(5),
  houseRulesSnapshot: z.string().trim().max(2000).optional(),
  additionalTerms: z.string().trim().max(2000).optional(),
});

export const ownerDecisionSchema = z.object({
  reason: z.string().trim().min(3).max(1000).optional(),
  message: z.string().trim().max(1500).optional(),
});

export const confirmTermsSchema = z.object({
  termsId: z.string().uuid(),
  agreed: z.literal(true),
});

export const cancellationRequestSchema = z.object({
  proposedEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(5).max(1500),
});

export const cancellationResponseSchema = z.object({
  decision: z.enum(['AGREE', 'DECLINE', 'DISPUTE']),
  responseNote: z.string().trim().max(1500).optional(),
});

export const extensionRequestSchema = z.object({
  newEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  monthlyRentInr: z.number().positive().max(500000).optional(),
  note: z.string().trim().max(1000).optional(),
});

export const submitPaymentEvidenceSchema = z.object({
  amountInr: z.number().positive().max(1000000),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  methodLabel: z.string().trim().min(2).max(60),
  referenceNumber: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
});

export const verifyPaymentSchema = z.object({
  decision: z.enum(['VERIFY', 'DISPUTE', 'REJECT']),
  note: z.string().trim().max(500).optional(),
});

export const adjustRentDueSchema = z.object({
  newAmountInr: z.number().nonnegative().max(1000000),
  status: z.enum(['DUE', 'WAIVED', 'DISPUTED']).optional(),
  reason: z.string().trim().min(3).max(500),
});

export const depositTransactionSchema = z.object({
  type: z.nativeEnum(DepositTransactionType),
  amountInr: z.number().positive().max(2000000),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(3).max(500),
  referenceNote: z.string().trim().max(300).optional(),
});

export const createUtilityBillSchema = z.object({
  propertyId: z.string().uuid(),
  title: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(60),
  billingMonth: z.string().regex(/^\d{4}-\d{2}$/),
  totalAmountInr: z.number().positive().max(500000),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  allocationRule: z.nativeEnum(BillAllocationRule),
  allocations: z
    .array(
      z.object({
        tenancyId: z.string().uuid(),
        value: z.number().nonnegative().optional(),
      }),
    )
    .min(1),
  note: z.string().trim().max(500).optional(),
});

export const createStudentExpenseSchema = z.object({
  tenancyId: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(60),
  amountInr: z.number().positive().max(500000),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().max(500).optional(),
});

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1).max(3000),
});

export const reportMessageSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
});

export const createComplaintSchema = z.object({
  category: z.nativeEnum(ComplaintCategory),
  subjectType: z.enum(['PROPERTY', 'USER', 'MESSAGE', 'REVIEW', 'OTHER']),
  subjectId: z.string().trim().max(100).optional(),
  title: z.string().trim().min(5).max(160),
  description: z.string().trim().min(15).max(3000),
});

export const adminResolveComplaintSchema = z.object({
  status: z.nativeEnum(ComplaintStatus),
  adminNote: z.string().trim().min(5).max(2000),
  resolutionSummary: z.string().trim().max(2000).optional(),
});

export const adminVerificationDecisionSchema = z.object({
  decision: z.enum([
    VerificationStatus.VERIFIED,
    VerificationStatus.CHANGES_REQUESTED,
    VerificationStatus.REJECTED,
  ]),
  reason: z.string().trim().min(3).max(1500),
});

export const adminListingDecisionSchema = z.object({
  decision: z.enum([
    PropertyStatus.APPROVED,
    PropertyStatus.CHANGES_REQUESTED,
    PropertyStatus.REJECTED,
    PropertyStatus.SUSPENDED,
  ]),
  reason: z.string().trim().min(3).max(1500),
});

export const createReviewSchema = z.object({
  tenancyId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(3).max(120),
  comment: z.string().trim().min(10).max(2000),
});

export const serviceCategorySchema = z.object({
  slug: z.string().trim().min(2).max(60).regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});

export const serviceListingSchema = z.object({
  categoryId: z.string().uuid(),
  providerName: z.string().trim().min(2).max(120),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(10).max(2000),
  serviceAreas: z.array(z.string().trim().max(80)).min(1).max(30),
  externalUrl: z.string().trim().url().max(500),
  priceSummary: z.string().trim().max(120).optional(),
  isActive: z.boolean().default(true),
});

export const notificationPreferencesSchema = z.object({
  emailRentalUpdates: z.boolean().optional(),
  emailMessages: z.boolean().optional(),
  emailRentReminders: z.boolean().optional(),
  inAppMarketingTips: z.boolean().optional(),
});
