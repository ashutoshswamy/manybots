// Social proof lives here, and only real proof belongs here. The section on the home page renders nothing while both
// lists are empty, so there are no placeholder quotes or invented logos.
//
// Add a testimonial only with the person's written OK to quote them by name and role.
// Add a logo only with the company's OK to show it, put the file in public/logos, and keep `name` accurate:
// it is the image's alt text.
export type Testimonial = { quote: string; name: string; role: string; company?: string };
export type Logo = { name: string; src: string; href?: string };

export const testimonials: Testimonial[] = [];
export const logos: Logo[] = [];
