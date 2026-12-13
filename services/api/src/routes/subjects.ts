import {Router} from 'express';
import {z} from 'zod';
import {createSubject,deleteSubject,getSubject,listSubjects,updateSubject} from '../subjects/service.js';
import {authenticate,requireRoles} from '../middleware/authentication.js';
import {validateBody} from '../middleware/validation.js';
const router=Router(), subjectType=z.enum(['THEORY','PRACTICAL']);
const createSchema=z.object({branchId:z.string().uuid(),code:z.string().trim().min(1).max(40),name:z.string().trim().min(2).max(160),type:subjectType});
const updateSchema=z.object({code:z.string().trim().min(1).max(40).optional(),name:z.string().trim().min(2).max(160).optional(),type:subjectType.optional()}).refine(v=>Object.keys(v).length>0,'At least one field must be provided.');
const isCode=(e:unknown,c:string)=>typeof e==='object'&&e!==null&&'code'in e&&e.code===c;
router.use(authenticate);
router.get('/subjects',async(req,res)=>{
 const branchId=typeof req.query.branchId==='string'?req.query.branchId:undefined;
 if(req.auth!.role!=='ADMIN'&&branchId&&!req.auth!.branchIds.includes(branchId)){res.status(403).json({error:{code:'FORBIDDEN',message:'You do not have access to this branch.'}});return;}
 const parsed=subjectType.safeParse(req.query.type);
 if(req.query.type!==undefined&&!parsed.success){res.status(400).json({error:{code:'INVALID_SUBJECT_TYPE',message:'Subject type must be THEORY or PRACTICAL.'}});return;}
 const subjects=await listSubjects({collegeId:req.auth!.collegeId,role:req.auth!.role,branchIds:req.auth!.branchIds,teacherId:req.auth!.teacherId,...(branchId?{branchId}:{}),...(typeof req.query.search==='string'?{search:req.query.search.trim().slice(0,80)}:{}),...(req.query.type!==undefined&&parsed.success?{type:parsed.data}:{})});
 res.status(200).json({subjects});
});
router.get('/subjects/:subjectId',async(req,res)=>{const subject=await getSubject({collegeId:req.auth!.collegeId,subjectId:req.params.subjectId!,role:req.auth!.role,branchIds:req.auth!.branchIds,teacherId:req.auth!.teacherId});if(!subject){res.status(404).json({error:{code:'SUBJECT_NOT_FOUND',message:'The subject was not found in your accessible scope.'}});return;}res.status(200).json({subject});});
router.post('/subjects',requireRoles('ADMIN'),validateBody(createSchema),async(req,res)=>{try{const subject=await createSubject({...req.body,collegeId:req.auth!.collegeId});if(!subject){res.status(404).json({error:{code:'BRANCH_NOT_FOUND',message:'The branch was not found in this college.'}});return;}res.status(201).json({subject});}catch(e){if(isCode(e,'P2002')){res.status(409).json({error:{code:'SUBJECT_CODE_ALREADY_EXISTS',message:'That subject code is already registered in this branch.'}});return;}throw e;}});
router.patch('/subjects/:subjectId',requireRoles('ADMIN'),validateBody(updateSchema),async(req,res)=>{try{const subject=await updateSubject({...req.body,collegeId:req.auth!.collegeId,subjectId:req.params.subjectId!});if(!subject){res.status(404).json({error:{code:'SUBJECT_NOT_FOUND',message:'The subject was not found in this college.'}});return;}res.status(200).json({subject});}catch(e){if(isCode(e,'P2002')){res.status(409).json({error:{code:'SUBJECT_CODE_ALREADY_EXISTS',message:'That subject code is already registered in this branch.'}});return;}throw e;}});
router.delete('/subjects/:subjectId',requireRoles('ADMIN'),async(req,res)=>{try{const deleted=await deleteSubject(req.auth!.collegeId,req.params.subjectId!);if(!deleted){res.status(404).json({error:{code:'SUBJECT_NOT_FOUND',message:'The subject was not found in this college.'}});return;}res.status(204).end();}catch(e){if(isCode(e,'P2003')||isCode(e,'P2014')){res.status(409).json({error:{code:'SUBJECT_IN_USE',message:'The subject cannot be deleted while teaching assignments depend on it.'}});return;}throw e;}});
export {router as subjectRouter};
