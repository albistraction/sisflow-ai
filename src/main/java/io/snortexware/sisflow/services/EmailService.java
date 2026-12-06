package io.snortexware.sisflow.services;

import lombok.RequiredArgsConstructor;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Compatibility facade for legacy callers. Email delivery is intentionally
 * delegated to notification-service through RabbitMQ; this service never
 * talks to Resend directly.
 */
@Service
@RequiredArgsConstructor
public class EmailService {

    private final RabbitTemplate rabbitTemplate;

    @Value("${notifications.exchange}")
    private String exchange;

    @Value("${notifications.email.routing-key}")
    private String routingKey;

    public void sendConfirmationEmail(String recipient, String token) {
        publish("CONFIRM_EMAIL", recipient, token);
    }

    public void sendPasswordResetEmail(String recipient, String token) {
        publish("RESET_PASSWORD", recipient, token);
    }

    private void publish(String template, String recipient, String token) {
        rabbitTemplate.convertAndSend(exchange, routingKey,
                new AuthEmailNotificationMessage(template, recipient, token));
    }

    private record AuthEmailNotificationMessage(String template, String recipient, String token) {}
}
