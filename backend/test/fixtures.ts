/** Request bodies shared by e2e tests. */

export const backendEngineerPosition = {
  title: 'Senior Backend Engineer',
  description: 'Design and run NestJS services backed by PostgreSQL.',
  mustHave: ['TypeScript', 'NestJS', 'PostgreSQL'],
  niceToHave: ['Docker', 'LLM integrations'],
  minYearsExperience: 4,
  location: 'Kyiv / Remote',
};

export const candidateApplication = {
  fullName: 'Olena Kovalenko',
  email: 'olena.kovalenko@example.com',
  phone: '+380 50 123 4567',
  location: 'Lviv, Ukraine',
  totalYearsExperience: 6,
  skills: ['TypeScript', 'NestJS', 'PostgreSQL', 'Docker'],
  experience: [
    {
      title: 'Backend Engineer',
      company: 'Fintech Co',
      startDate: '2022-03',
      endDate: null,
      description:
        'Built payment APIs in NestJS, owned the Postgres schema and migrations.',
    },
    {
      title: 'Node.js Developer',
      company: 'Web Agency',
      startDate: '2019-01',
      endDate: '2022-02',
      description: 'Express and TypeScript services for client projects.',
    },
  ],
  education: [
    {
      degree: 'BSc Computer Science',
      institution: 'Lviv Polytechnic',
      graduationYear: 2019,
    },
  ],
  coverLetter:
    'I enjoy building reliable backends and want to work on AI features.',
  links: ['https://github.com/example'],
};
