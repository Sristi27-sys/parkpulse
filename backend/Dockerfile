# syntax=docker/dockerfile:1

# ---- Build: Maven wrapper + JDK 21 -------------------------------------------------------------
FROM eclipse-temurin:21-jdk-noble AS build
WORKDIR /workspace

# Dependencies first, so they are cached until pom.xml changes.
COPY mvnw pom.xml ./
COPY .mvn .mvn
RUN ./mvnw -B -q dependency:go-offline

COPY src src
RUN ./mvnw -B -q package -DskipTests && cp target/parkpulse-api.jar /workspace/app.jar

# ---- Run: JRE only, non-root -------------------------------------------------------------------
FROM eclipse-temurin:21-jre-noble
RUN groupadd --system parkpulse && useradd --system --gid parkpulse --no-create-home parkpulse
WORKDIR /app
COPY --from=build --chown=parkpulse:parkpulse /workspace/app.jar app.jar
USER parkpulse

# Render's free plan has 512 MB: size the heap from the container limit and use the small serial GC.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+UseSerialGC" \
    PORT=8080
EXPOSE 8080
# Health is checked over HTTP by the platform: GET /api/actuator/health (see render.yaml).
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
