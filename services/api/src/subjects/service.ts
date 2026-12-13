import { prisma } from '../db/prisma.js';
const subjectSelect = { id:true, branchId:true, code:true, name:true, type:true, createdAt:true, updatedAt:true, branch:{select:{id:true,name:true,code:true}} } as const;
export async function listSubjects(input:{collegeId:string;role:'ADMIN'|'HOD'|'TEACHER';branchIds:string[];teacherId?:string|null;branchId?:string;search?:string;type?:'THEORY'|'PRACTICAL'}) {
 if(input.role==='TEACHER'&&!input.teacherId)return [];
 const allowed=input.role==='ADMIN'?(input.branchId?[input.branchId]:undefined):input.role==='HOD'?input.branchIds.filter(id=>!input.branchId||id===input.branchId):(input.branchId?[input.branchId]:undefined);
 if(input.role==='HOD'&&input.branchId&&!input.branchIds.includes(input.branchId))return [];
 return prisma.subject.findMany({where:{branch:{collegeId:input.collegeId},...(allowed?{branchId:{in:allowed}}:{}),...(input.teacherId&&input.role==='TEACHER'?{assignments:{some:{teacherId:input.teacherId}}}:{}),...(input.type?{type:input.type}:{}),...(input.search?{OR:[{code:{contains:input.search,mode:'insensitive'}},{name:{contains:input.search,mode:'insensitive'}}]}:{})},orderBy:[{name:'asc'},{code:'asc'}],select:subjectSelect});
}
export async function getSubject(input:{collegeId:string;subjectId:string;role:'ADMIN'|'HOD'|'TEACHER';branchIds:string[];teacherId?:string|null}) {
 if(input.role==='TEACHER'&&!input.teacherId)return null;
 return prisma.subject.findFirst({where:{id:input.subjectId,branch:{collegeId:input.collegeId},...(input.role==='HOD'?{branchId:{in:input.branchIds}}:{}),...(input.role==='TEACHER'?{assignments:{some:{teacherId:input.teacherId!}}}:{})},select:subjectSelect});
}
export async function createSubject(input:{collegeId:string;branchId:string;code:string;name:string;type:'THEORY'|'PRACTICAL'}) {
 const branch=await prisma.branch.findFirst({where:{id:input.branchId,collegeId:input.collegeId},select:{id:true}}); if(!branch)return null;
 return prisma.subject.create({data:{branchId:input.branchId,code:input.code,name:input.name,type:input.type},select:subjectSelect});
}
export async function updateSubject(input:{collegeId:string;subjectId:string;code?:string;name?:string;type?:'THEORY'|'PRACTICAL'}) {
 const result=await prisma.subject.updateMany({where:{id:input.subjectId,branch:{collegeId:input.collegeId}},data:{...(input.code!==undefined?{code:input.code}:{}),...(input.name!==undefined?{name:input.name}:{}),...(input.type!==undefined?{type:input.type}:{})}});
 if(result.count!==1)return null;
 return prisma.subject.findFirst({where:{id:input.subjectId,branch:{collegeId:input.collegeId}},select:subjectSelect});
}
export async function deleteSubject(collegeId:string,subjectId:string) {const result=await prisma.subject.deleteMany({where:{id:subjectId,branch:{collegeId}}});return result.count===1;}
