import { getCollegeGeminiCredentials } from '../ai/configuration-service.js';
import { prisma } from '../db/prisma.js';

type Role = 'ADMIN' | 'HOD' | 'TEACHER';

export type PaperSectionSpec = {
  title: string;
  questionType: 'MCQ' | 'SHORT' | 'LONG';
  count: number;
  marksPerQuestion: number;
};

export type PaperItem = {
  sectionTitle: string;
  questionType: 'MCQ' | 'SHORT' | 'LONG';
  prompt: string;
  options?: string[];
  marks: number;
  unitId?: string | null;
  topicId?: string | null;
  courseOutcomeCode?: string | null;
};

async function findAccessibleSubject(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  subjectId: string;
}) {
  return prisma.curriculumSubject.findFirst({
    where: {
      id: input.subjectId,
      curriculum: { collegeId: input.collegeId },
      ...(input.role === 'ADMIN' ? {} : { branchId: { in: input.branchIds } }),
    },
    include: {
      curriculum: { select: { id: true, code: true, name: true } },
      branch: { select: { id: true, code: true, name: true } },
      units: {
        orderBy: { number: 'asc' },
        include: { topics: { orderBy: { number: 'asc' } } },
      },
      courseOutcomes: { orderBy: { code: 'asc' } },
    },
  });
}

export async function listCourseOutcomes(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  subjectId: string;
}) {
  const subject = await findAccessibleSubject(input);
  if (!subject) return null;
  return subject.courseOutcomes;
}

export async function createCourseOutcome(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  subjectId: string;
  code: string;
  description: string;
}) {
  const subject = await findAccessibleSubject(input);
  if (!subject) return null;
  return prisma.courseOutcome.create({
    data: {
      curriculumSubjectId: subject.id,
      code: input.code,
      description: input.description,
    },
  });
}

export async function deleteCourseOutcome(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  coId: string;
}) {
  const existing = await prisma.courseOutcome.findFirst({
    where: {
      id: input.coId,
      subject: {
        curriculum: { collegeId: input.collegeId },
        ...(input.role === 'ADMIN' ? {} : { branchId: { in: input.branchIds } }),
      },
    },
    select: { id: true },
  });
  if (!existing) return false;
  await prisma.courseOutcome.delete({ where: { id: existing.id } });
  return true;
}

export async function listQuestionBank(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  subjectId?: string;
  unitId?: string;
  topicId?: string;
  questionType?: 'MCQ' | 'SHORT' | 'LONG';
}) {
  return prisma.questionBankItem.findMany({
    where: {
      collegeId: input.collegeId,
      ...(input.role === 'ADMIN' ? {} : { subject: { branchId: { in: input.branchIds } } }),
      ...(input.subjectId ? { curriculumSubjectId: input.subjectId } : {}),
      ...(input.unitId ? { unitId: input.unitId } : {}),
      ...(input.topicId ? { topicId: input.topicId } : {}),
      ...(input.questionType ? { questionType: input.questionType } : {}),
    },
    orderBy: [{ createdAt: 'desc' }],
    include: {
      courseOutcome: { select: { id: true, code: true, description: true } },
    },
  });
}

export async function createQuestionBankItem(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  userId: string;
  subjectId: string;
  unitId?: string | null;
  topicId?: string | null;
  courseOutcomeId?: string | null;
  questionType: 'MCQ' | 'SHORT' | 'LONG';
  prompt: string;
  options?: string[];
  marks: number;
}) {
  const subject = await findAccessibleSubject(input);
  if (!subject) return null;
  return prisma.questionBankItem.create({
    data: {
      collegeId: input.collegeId,
      curriculumSubjectId: subject.id,
      unitId: input.unitId ?? null,
      topicId: input.topicId ?? null,
      courseOutcomeId: input.courseOutcomeId ?? null,
      questionType: input.questionType,
      prompt: input.prompt,
      options: input.options ?? [],
      marks: input.marks,
      createdById: input.userId,
    },
    include: {
      courseOutcome: { select: { id: true, code: true, description: true } },
    },
  });
}

export async function deleteQuestionBankItem(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  questionId: string;
}) {
  const existing = await prisma.questionBankItem.findFirst({
    where: {
      id: input.questionId,
      collegeId: input.collegeId,
      ...(input.role === 'ADMIN' ? {} : { subject: { branchId: { in: input.branchIds } } }),
    },
    select: { id: true },
  });
  if (!existing) return false;
  await prisma.questionBankItem.delete({ where: { id: existing.id } });
  return true;
}

export async function listPaperPatterns(collegeId: string) {
  return prisma.paperPattern.findMany({
    where: { collegeId },
    orderBy: [{ createdAt: 'desc' }],
  });
}

export async function createPaperPattern(input: {
  collegeId: string;
  userId: string;
  name: string;
  totalMarks: number;
  durationMinutes: number;
  instructions?: string | null;
  sections: PaperSectionSpec[];
}) {
  return prisma.paperPattern.create({
    data: {
      collegeId: input.collegeId,
      name: input.name,
      totalMarks: input.totalMarks,
      durationMinutes: input.durationMinutes,
      instructions: input.instructions ?? null,
      sectionsJson: input.sections,
      createdById: input.userId,
    },
  });
}

export async function deletePaperPattern(collegeId: string, patternId: string) {
  const res = await prisma.paperPattern.deleteMany({
    where: { id: patternId, collegeId },
  });
  return res.count === 1;
}

const paperInclude = {
  subject: {
    select: {
      id: true,
      code: true,
      name: true,
      semester: true,
      curriculum: { select: { id: true, code: true, name: true } },
      branch: { select: { id: true, code: true, name: true } },
    },
  },
  pattern: true,
  versions: {
    orderBy: { version: 'desc' as const },
    include: {
      createdBy: { select: { id: true, fullName: true } },
    },
  },
  createdBy: { select: { id: true, fullName: true } },
  approvedBy: { select: { id: true, fullName: true } },
};

export async function listQuestionPapers(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  subjectId?: string;
}) {
  return prisma.questionPaper.findMany({
    where: {
      collegeId: input.collegeId,
      ...(input.role === 'ADMIN' ? {} : { subject: { branchId: { in: input.branchIds } } }),
      ...(input.subjectId ? { curriculumSubjectId: input.subjectId } : {}),
    },
    orderBy: [{ updatedAt: 'desc' }],
    include: paperInclude,
  });
}

export async function getQuestionPaper(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  paperId: string;
}) {
  return prisma.questionPaper.findFirst({
    where: {
      id: input.paperId,
      collegeId: input.collegeId,
      ...(input.role === 'ADMIN' ? {} : { subject: { branchId: { in: input.branchIds } } }),
    },
    include: paperInclude,
  });
}

export async function createQuestionPaper(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  userId: string;
  subjectId: string;
  patternId?: string | null;
  title: string;
  requiresHodApproval?: boolean;
  items?: PaperItem[];
  sourceCoverageNote?: string | null;
}) {
  const subject = await findAccessibleSubject(input);
  if (!subject) return null;

  return prisma.questionPaper.create({
    data: {
      collegeId: input.collegeId,
      curriculumSubjectId: subject.id,
      patternId: input.patternId ?? null,
      title: input.title,
      requiresHodApproval: input.requiresHodApproval ?? false,
      createdById: input.userId,
      versions: {
        create: {
          version: 1,
          itemsJson: input.items ?? [],
          sourceCoverageNote: input.sourceCoverageNote ?? null,
          generatedWithAi: false,
          createdById: input.userId,
        },
      },
    },
    include: paperInclude,
  });
}

export async function addPaperVersion(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  userId: string;
  paperId: string;
  items: PaperItem[];
  sourceCoverageNote?: string | null;
  generatedWithAi?: boolean;
}) {
  const paper = await getQuestionPaper({
    collegeId: input.collegeId,
    role: input.role,
    branchIds: input.branchIds,
    paperId: input.paperId,
  });
  if (!paper) return null;
  const nextVersion = (paper.versions[0]?.version ?? 0) + 1;
  await prisma.questionPaperVersion.create({
    data: {
      questionPaperId: paper.id,
      version: nextVersion,
      itemsJson: input.items,
      sourceCoverageNote: input.sourceCoverageNote ?? null,
      generatedWithAi: input.generatedWithAi ?? false,
      createdById: input.userId,
    },
  });
  return getQuestionPaper({
    collegeId: input.collegeId,
    role: input.role,
    branchIds: input.branchIds,
    paperId: paper.id,
  });
}

export async function transitionQuestionPaper(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  userId: string;
  paperId: string;
  action: 'SUBMIT' | 'APPROVE' | 'REJECT';
}) {
  const paper = await getQuestionPaper(input);
  if (!paper) return { kind: 'NOT_FOUND' as const };
  if (input.action === 'SUBMIT') {
    await prisma.questionPaper.update({
      where: { id: paper.id },
      data: { status: 'SUBMITTED_FOR_REVIEW' },
    });
  } else if (input.action === 'APPROVE') {
    await prisma.questionPaper.update({
      where: { id: paper.id },
      data: {
        status: 'APPROVED',
        approvedById: input.userId,
        approvedAt: new Date(),
      },
    });
  } else {
    await prisma.questionPaper.update({
      where: { id: paper.id },
      data: { status: 'REJECTED' },
    });
  }
  return {
    kind: 'OK' as const,
    paper: await getQuestionPaper(input),
  };
}

export async function generateQuestionPaper(input: {
  collegeId: string;
  role: Role;
  branchIds: string[];
  userId: string;
  paperId: string;
  unitIds?: string[];
  topicIds?: string[];
  useAi: boolean;
}) {
  const paper = await getQuestionPaper(input);
  if (!paper) return { kind: 'NOT_FOUND' as const };
  const subject = await findAccessibleSubject({
    collegeId: input.collegeId,
    role: input.role,
    branchIds: input.branchIds,
    subjectId: paper.curriculumSubjectId,
  });
  if (!subject) return { kind: 'NOT_FOUND' as const };

  const selectedUnits = subject.units.filter(
    (u) => !input.unitIds || input.unitIds.length === 0 || input.unitIds.includes(u.id),
  );
  if (selectedUnits.length === 0) {
    return { kind: 'NO_SYLLABUS_UNITS' as const };
  }

  const sections: PaperSectionSpec[] = Array.isArray(paper.pattern?.sectionsJson)
    ? (paper.pattern!.sectionsJson as PaperSectionSpec[])
    : [
        { title: 'Part A — Short Questions', questionType: 'SHORT', count: 5, marksPerQuestion: 2 },
        { title: 'Part B — Long Questions', questionType: 'LONG', count: 2, marksPerQuestion: 5 },
      ];

  if (!input.useAi) {
    const bank = await listQuestionBank({
      collegeId: input.collegeId,
      role: input.role,
      branchIds: input.branchIds,
      subjectId: subject.id,
    });
    const filtered = bank.filter((q) => {
      if (input.topicIds && input.topicIds.length > 0 && q.topicId) {
        return input.topicIds.includes(q.topicId);
      }
      if (input.unitIds && input.unitIds.length > 0 && q.unitId) {
        return input.unitIds.includes(q.unitId);
      }
      return true;
    });

    const items: PaperItem[] = [];
    const usedIds = new Set<string>();
    for (const sec of sections) {
      const candidates = filtered.filter(
        (q) => q.questionType === sec.questionType && !usedIds.has(q.id),
      );
      for (let i = 0; i < sec.count && i < candidates.length; i++) {
        const q = candidates[i]!;
        usedIds.add(q.id);
        items.push({
          sectionTitle: sec.title,
          questionType: sec.questionType,
          prompt: q.prompt,
          options: q.options,
          marks: sec.marksPerQuestion,
          unitId: q.unitId,
          topicId: q.topicId,
          courseOutcomeCode: q.courseOutcome?.code ?? null,
        });
      }
    }

    const updated = await addPaperVersion({
      collegeId: input.collegeId,
      role: input.role,
      branchIds: input.branchIds,
      userId: input.userId,
      paperId: paper.id,
      items,
      sourceCoverageNote: `Generated from local question bank (${items.length} questions) across ${selectedUnits.length} unit(s).`,
      generatedWithAi: false,
    });
    return { kind: 'OK' as const, paper: updated };
  }

  const creds = await getCollegeGeminiCredentials(input.collegeId);
  if (!creds) {
    return { kind: 'AI_NOT_CONFIGURED' as const };
  }

  const syllabusContext = selectedUnits.map((u) => ({
    unitNumber: u.number,
    unitTitle: u.title,
    topics: u.topics
      .filter((t) => !input.topicIds || input.topicIds.length === 0 || input.topicIds.includes(t.id))
      .map((t) => ({ number: t.number, title: t.title })),
  }));

  const prompt = [
    `Generate a polytechnic examination question paper for ${subject.code} - ${subject.name}.`,
    `STRICT RULES:`,
    `1. Use ONLY the provided syllabus units, topics, and Course Outcomes. Never invent syllabus topics.`,
    `2. Do NOT include any answer key, solutions, or difficulty labels.`,
    `3. Return valid JSON matching: { "items": [ { "sectionTitle": string, "questionType": "MCQ"|"SHORT"|"LONG", "prompt": string, "options": string[], "marks": number, "courseOutcomeCode": string|null } ], "sourceCoverageNote": string }`,
    `Course Outcomes: ${JSON.stringify(subject.courseOutcomes.map((c) => ({ code: c.code, description: c.description })))}`,
    `Syllabus Units & Topics: ${JSON.stringify(syllabusContext)}`,
    `Paper Sections Required: ${JSON.stringify(sections)}`,
  ].join('\n');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(creds.model)}:generateContent`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': creds.apiKey,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) {
    return { kind: 'AI_PROVIDER_ERROR' as const, status: response.status };
  }

  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  let parsed: { items?: PaperItem[]; sourceCoverageNote?: string };
  try {
    parsed = JSON.parse(rawText) as { items?: PaperItem[]; sourceCoverageNote?: string };
  } catch {
    return { kind: 'AI_INVALID_RESPONSE' as const };
  }

  const items = Array.isArray(parsed.items) ? parsed.items : [];
  const updated = await addPaperVersion({
    collegeId: input.collegeId,
    role: input.role,
    branchIds: input.branchIds,
    userId: input.userId,
    paperId: paper.id,
    items,
    sourceCoverageNote: parsed.sourceCoverageNote ?? `Generated via Gemini (${creds.model}) from ${selectedUnits.length} syllabus unit(s).`,
    generatedWithAi: true,
  });
  return { kind: 'OK' as const, paper: updated };
}
