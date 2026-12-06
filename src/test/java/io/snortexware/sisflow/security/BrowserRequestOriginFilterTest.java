package io.snortexware.sisflow.security;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

class BrowserRequestOriginFilterTest {
    private final BrowserRequestOriginFilter filter = new BrowserRequestOriginFilter("https://app.example.com");

    @Test void acceptsConfiguredOriginForCookieWrite() throws Exception {
        MockHttpServletRequest request = cookieWrite();
        request.addHeader("Origin", "https://app.example.com");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(chain.getRequest()).isNotNull();
    }

    @Test void rejectsMissingOriginForCookieWrite() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(cookieWrite(), response, chain);

        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(chain.getRequest()).isNull();
    }

    @Test void bearerClientsDoNotRequireBrowserOrigin() throws Exception {
        MockHttpServletRequest request = cookieWrite();
        request.addHeader("Authorization", "Bearer service-token");
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, new MockHttpServletResponse(), chain);

        assertThat(chain.getRequest()).isNotNull();
    }

    private MockHttpServletRequest cookieWrite() {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/tickets");
        request.setCookies(new Cookie("sisflow_access", "token"));
        return request;
    }
}
