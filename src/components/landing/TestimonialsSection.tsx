import { testimonials } from './landing-data'

export function TestimonialsSection() {
  return (
    <section className="testimonials" aria-label="Depoimentos demonstrativos">
      <div className="landing-container testimonials__grid">
        {testimonials.map((testimonial, index) => (
          <article className="testimonial-card" key={index}>
            <blockquote>“{testimonial.quote}”</blockquote>
            <footer>
              <span className="testimonial-avatar" aria-hidden="true">●</span>
              <div>
                <strong>{testimonial.name}</strong>
                <span>{testimonial.role}</span>
                <span className="testimonial-stars" aria-label="5 de 5 estrelas">★★★★★</span>
              </div>
            </footer>
          </article>
        ))}
      </div>
    </section>
  )
}
