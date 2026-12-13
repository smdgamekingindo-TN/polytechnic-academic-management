import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/authentication.js';
import { validateBody } from '../middleware/validation.js';
import * as service from '../timetable-configuration/service.js';

const router=Router();
const roomCreate=z.object({branchId:z.string().uuid().nullable().optional(),code:z.string().trim().min(1).max(24),name:z.string().trim().min(1).max(120),type:z.enum(['CLASSROOM','LABORATORY']),capacity:z.number().int().positive().max(10000),equipment:z.array(z.string().trim().min(1).max(80)).max(100).default([]),isActive:z.boolean().default(true)});
const roomUpdate=roomCreate.partial().refine(v=>Object.keys(v).length>0,'At least one field is required.');
const dayCreate=z.object({dayOfWeek:z.number().int().min(1).max(7),isWorking:z.boolean().default(true)});
const dayUpdate=dayCreate.partial().refine(v=>Object.keys(v).length>0,'At least one field is required.');
const slotFields={sequence:z.number().int().positive(),label:z.string().trim().min(1).max(80),startsAtMinute:z.number().int().min(0).max(1439),endsAtMinute:z.number().int().min(1).max(1440),type:z.enum(['PERIOD','BREAK']).default('PERIOD')};
const slotBase=z.object(slotFields);
const slotCreate=slotBase.refine(v=>v.endsAtMinute>v.startsAtMinute,'End time must be after start time.');
const slotUpdate=slotBase.partial().refine(v=>Object.keys(v).length>0,'At least one field is required.').refine(v=>v.startsAtMinute===undefined||v.endsAtMinute===undefined||v.endsAtMinute>v.startsAtMinute,'When both times are supplied, end time must be after start time.');
const conflict=(e:unknown)=>typeof e==='object'&&e!==null&&'code'in e&&e.code==='P2002';
const notFound=(res:any,resource:string)=>res.status(404).json({error:{code:resource+'_NOT_FOUND',message:'The requested resource was not found in this college.'}});
router.use(authenticate);

router.get('/rooms',async(req,res)=>{const branchId=typeof req.query.branchId==='string'?req.query.branchId:undefined;if(branchId&&req.auth!.role!=='ADMIN'&&!req.auth!.branchIds.includes(branchId)){res.status(403).json({error:{code:'FORBIDDEN',message:'You do not have access to this branch.'}});return;}res.json({rooms:await service.listRooms({collegeId:req.auth!.collegeId,role:req.auth!.role,branchIds:req.auth!.branchIds,...(branchId?{branchId}:{})})});});
router.get('/rooms/:roomId',async(req,res)=>{const room=await service.getRoom(req.auth!.collegeId,req.params.roomId!);if(!room|| (req.auth!.role!=='ADMIN'&&room.branchId!==null&&!req.auth!.branchIds.includes(room.branchId)))return notFound(res,'ROOM');res.json({room});});
router.post('/rooms',requireRoles('ADMIN'),validateBody(roomCreate),async(req,res)=>{try{const r=await service.createRoom({...req.body,collegeId:req.auth!.collegeId});if(r.kind==='BRANCH_NOT_FOUND'){notFound(res,'BRANCH');return;}res.status(201).json({room:r.room});}catch(e){if(conflict(e)){res.status(409).json({error:{code:'ROOM_CODE_ALREADY_EXISTS',message:'A room with this code already exists.'}});return;}throw e;}});
router.patch('/rooms/:roomId',requireRoles('ADMIN'),validateBody(roomUpdate),async(req,res)=>{try{const r=await service.updateRoom({...req.body,collegeId:req.auth!.collegeId,id:req.params.roomId!});if(r.kind==='BRANCH_NOT_FOUND'){notFound(res,'BRANCH');return;}if(r.kind==='NOT_FOUND'){notFound(res,'ROOM');return;}res.json({room:r.room});}catch(e){if(conflict(e)){res.status(409).json({error:{code:'ROOM_CODE_ALREADY_EXISTS',message:'A room with this code already exists.'}});return;}throw e;}});
router.delete('/rooms/:roomId',requireRoles('ADMIN'),async(req,res)=>{try{if(!await service.deleteRoom(req.auth!.collegeId,req.params.roomId!)){notFound(res,'ROOM');return;}res.status(204).end();}catch(e){if(typeof e==='object'&&e!==null&&'code'in e&&e.code==='P2003'){res.status(409).json({error:{code:'ROOM_IN_USE',message:'The room cannot be deleted while timetable records depend on it.'}});return;}throw e;}});

router.get('/schedule-days',async(req,res)=>res.json({scheduleDays:await service.listScheduleDays(req.auth!.collegeId)}));
router.post('/schedule-days',requireRoles('ADMIN'),validateBody(dayCreate),async(req,res)=>{try{res.status(201).json({scheduleDay:await service.createScheduleDay({...req.body,collegeId:req.auth!.collegeId})});}catch(e){if(conflict(e)){res.status(409).json({error:{code:'SCHEDULE_DAY_ALREADY_EXISTS',message:'This weekday is already configured.'}});return;}throw e;}});
router.patch('/schedule-days/:dayId',requireRoles('ADMIN'),validateBody(dayUpdate),async(req,res)=>{try{const day=await service.updateScheduleDay({...req.body,collegeId:req.auth!.collegeId,id:req.params.dayId!});if(!day){notFound(res,'SCHEDULE_DAY');return;}res.json({scheduleDay:day});}catch(e){if(conflict(e)){res.status(409).json({error:{code:'SCHEDULE_DAY_ALREADY_EXISTS',message:'This weekday is already configured.'}});return;}throw e;}});
router.delete('/schedule-days/:dayId',requireRoles('ADMIN'),async(req,res)=>{if(!await service.deleteScheduleDay(req.auth!.collegeId,req.params.dayId!)){notFound(res,'SCHEDULE_DAY');return;}res.status(204).end();});

router.get('/period-slots',async(req,res)=>res.json({periodSlots:await service.listPeriodSlots(req.auth!.collegeId)}));
router.post('/period-slots',requireRoles('ADMIN'),validateBody(slotCreate),async(req,res)=>{try{res.status(201).json({periodSlot:await service.createPeriodSlot({...req.body,collegeId:req.auth!.collegeId})});}catch(e){if(conflict(e)){res.status(409).json({error:{code:'PERIOD_SLOT_SEQUENCE_ALREADY_EXISTS',message:'This slot sequence is already configured.'}});return;}throw e;}});
router.patch('/period-slots/:slotId',requireRoles('ADMIN'),validateBody(slotUpdate),async(req,res)=>{try{const slot=await service.updatePeriodSlot({...req.body,collegeId:req.auth!.collegeId,id:req.params.slotId!});if(!slot){notFound(res,'PERIOD_SLOT');return;}res.json({periodSlot:slot});}catch(e){if(conflict(e)){res.status(409).json({error:{code:'PERIOD_SLOT_SEQUENCE_ALREADY_EXISTS',message:'This slot sequence is already configured.'}});return;}throw e;}});
router.delete('/period-slots/:slotId',requireRoles('ADMIN'),async(req,res)=>{if(!await service.deletePeriodSlot(req.auth!.collegeId,req.params.slotId!)){notFound(res,'PERIOD_SLOT');return;}res.status(204).end();});
export {router as timetableConfigurationRouter};
