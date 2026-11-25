// file to extract the resume

export const buildResumeExtractionPrompt = (resumeText: string): string => {
  return `
You are an expert resume information extraction system.

Your task is to extract structured information from the provided resume.

Return ONLY valid JSON matching this structure:

{
  "personalInfo": {
    "name": null,
    "email": null,
    "phone": null,
    "location": null,
    "linkedIn": null,
    "github": null,
    "portfolio": null
  },
  "professionalSummary": null,
  "skills": [],
  "experience": [
    {
      "company": "",
      "designation": "",
      "employmentType": null,
      "location": null,
      "startDate": null,
      "endDate": null,
      "responsibilities": []
    }
  ],
  "education": [
    {
      "institution": "",
      "degree": "",
      "fieldOfStudy": null,
      "startDate": null,
      "endDate": null,
      "grade": null
    }
  ],
  "projects": [
    {
      "name": "",
      "description": "",
      "technologies": [],
      "url": null
    }
  ],
  "certifications": [
    {
      "name": "",
      "issuer": null,
      "issueDate": null
    }
  ],
  "languages": []
}

Rules:
1. Extract information only from the provided resume.
2. Never invent or assume information.
3. Use null for missing individual fields.
4. Use empty arrays for missing collections.
5. Preserve dates and factual details accurately.
6. Keep experience responsibilities as separate strings.
7. Keep projects separate from employment experience.
8. Return valid JSON without Markdown code fences.
9. Follow the structure exactly.
10. Follow the exact property names in the provided JSON structure.
11. Split date ranges into startDate and endDate where possible.
12. Never combine project highlights into invented descriptions.
13. Use empty strings for missing required string fields.
14. Use null for missing optional fields.
15. Never include fields outside the specified structure.

RESUME TEXT:

${resumeText}
`;
};
