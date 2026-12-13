import { prisma } from '../db/prisma.js';

const roomSelect = { id:true, collegeId:true, branchId:true, code:true, name:true, type:true, capacity:true, equipment:true, isActive:true, createdAt:true, updatedAt:true } as const;
const daySelect = { id:true, collegeId:true, dayOfWeek:true, isWorking:true } as const;
const slotSelect = { id:true, collegeId:true, sequence:true, label:true, startsAtMinute:true, endsAtMinute:true, type:true } as const;

export async function listRooms(input:{collegeId:string;role:'ADMIN'|'HOD'|'TEACHER';branchIds:string[];branchId?:string}) {
 return prisma.room.findMany({where:{collegeId:input.collegeId,...(input.role==='ADMIN'?{}:{OR:[{branchId:null},{branchId:{in:input.branchIds}}]}),...(input.branchId?{branchId:input.branchId}:{})},orderBy:[{type:'asc'},{code:'asc'}],select:roomSelect});
}
export async function getRoom(collegeId:string,id:string) { return prisma.room.findFirst({where:{id,collegeId},select:roomSelect}); }
export async function createRoom(input:{collegeId:string;branchId?:string|null;code:string;name:string;type:'CLASSROOM'|'LABORATORY';capacity:number;equipment:string[];isActive:boolean}) {
 if(input.branchId){const branch=await prisma.branch.findFirst({where:{id:input.branchId,collegeId:input.collegeId},select:{id:true}});if(!branch)return {kind:'BRANCH_NOT_FOUND' as const};}
 const room=await prisma.room.create({data:{...input,branchId:input.branchId??null},select:roomSelect});return {kind:'CREATED' as const,room};
}
export async function updateRoom(input:{collegeId:string;id:string;branchId?:string|null;code?:string;name?:string;type?:'CLASSROOM'|'LABORATORY';capacity?:number;equipment?:string[];isActive?:boolean}) {
 if(input.branchId){const branch=await prisma.branch.findFirst({where:{id:input.branchId,collegeId:input.collegeId},select:{id:true}});if(!branch)return {kind:'BRANCH_NOT_FOUND' as const};}
 const {id,collegeId,...data}=input;const changed=await prisma.room.updateMany({where:{id,collegeId},data});if(!changed.count)return {kind:'NOT_FOUND' as const};return {kind:'UPDATED' as const,room:await getRoom(collegeId,id)};
}
export async function deleteRoom(collegeId:string,id:string){const r=await prisma.room.deleteMany({where:{id,collegeId}});return r.count===1;}

export async function listScheduleDays(collegeId:string){return prisma.scheduleDay.findMany({where:{collegeId},orderBy:{dayOfWeek:'asc'},select:daySelect});}
export async function createScheduleDay(input:{collegeId:string;dayOfWeek:number;isWorking:boolean}){return prisma.scheduleDay.create({data:input,select:daySelect});}
export async function updateScheduleDay(input:{collegeId:string;id:string;dayOfWeek?:number;isWorking?:boolean}){const{id,collegeId,...data}=input;const r=await prisma.scheduleDay.updateMany({where:{id,collegeId},data});return r.count?prisma.scheduleDay.findFirst({where:{id,collegeId},select:daySelect}):null;}
export async function deleteScheduleDay(collegeId:string,id:string){const r=await prisma.scheduleDay.deleteMany({where:{id,collegeId}});return r.count===1;}

export async function listPeriodSlots(collegeId:string){return prisma.periodSlot.findMany({where:{collegeId},orderBy:{sequence:'asc'},select:slotSelect});}
export async function createPeriodSlot(input:{collegeId:string;sequence:number;label:string;startsAtMinute:number;endsAtMinute:number;type:'PERIOD'|'BREAK'}){return prisma.periodSlot.create({data:input,select:slotSelect});}
export async function updatePeriodSlot(input:{collegeId:string;id:string;sequence?:number;label?:string;startsAtMinute?:number;endsAtMinute?:number;type?:'PERIOD'|'BREAK'}){const{id,collegeId,...data}=input;const r=await prisma.periodSlot.updateMany({where:{id,collegeId},data});return r.count?prisma.periodSlot.findFirst({where:{id,collegeId},select:slotSelect}):null;}
export async function deletePeriodSlot(collegeId:string,id:string){const r=await prisma.periodSlot.deleteMany({where:{id,collegeId}});return r.count===1;}
