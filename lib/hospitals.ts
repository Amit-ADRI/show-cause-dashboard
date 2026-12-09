import type { PipelineStage } from "mongoose";

/**
 * Aggregation stages that collapse notices into one row per hospital.
 * Expects documents to be sorted newest-first before these stages so
 * that `$first` picks the most recent name / action.
 */
export const hospitalGroupStages: PipelineStage[] = [
  { $sort: { updatedAt: -1 } },
  {
    $group: {
      _id: "$hospitalId",
      hospitalName: { $first: "$hospitalName" },
      district: { $first: "$district" },
      totalNotices: { $sum: 1 },
      openCases: { $sum: { $cond: [{ $eq: ["$stage", "closed"] }, 0, 1] } },
      lastActivity: { $max: "$updatedAt" },
      latestAction: { $first: "$actionTaken" },
      lastComplaintDate: { $max: "$complaintDate" },
    },
  },
  {
    $project: {
      _id: 0,
      hospitalId: "$_id",
      hospitalName: 1,
      district: 1,
      totalNotices: 1,
      openCases: 1,
      lastActivity: 1,
      latestAction: 1,
      lastComplaintDate: 1,
    },
  },
];
